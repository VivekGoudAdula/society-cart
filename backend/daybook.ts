import type { Db } from "mongodb";
import { compile, extraBill } from "../frontend/src/buying";
import type { Customer } from "../frontend/src/ledger";
import {
  istDateKey,
  type DaybookEntry,
  type DaybookType,
} from "../frontend/src/daybookModel";
import type { Room } from "./room-api";

export type DaybookDraft = {
  type: DaybookType;
  amount: number;
  category: string;
  note: string;
};

const VALID_TYPES = new Set<DaybookType>([
  "sale_cash",
  "sale_upi",
  "expense",
  "purchase",
]);

/** Fallback local parser for offline / test environments when GROQ_API_KEY is absent or rate-limited. */
export function parseDaybookLocal(raw: string): DaybookDraft[] {
  const parts = raw
    .split(/[,;+\n।]|\s+(?:and|aur|और|మరియు)\s+/iu)
    .map((p) => p.trim())
    .filter(Boolean);
  const drafts: DaybookDraft[] = [];
  for (const part of parts) {
    const nums = part.match(/-?\d+(?:\.\d+)?/g);
    if (!nums || nums.length !== 1) continue;
    const amount = Number(nums[0]);
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 10000000) continue;
    const note = part
      .replace(nums[0], "")
      .replace(/\b(?:rs|rupees?|inr|₹|रुपये|రూపాయలు)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!note) continue;
    const lower = note.toLowerCase();
    let type: DaybookType = "expense";
    let category = "General";
    if (/(upi|paytm|phonepe|gpay|online|qr|digital)/i.test(lower)) {
      type = "sale_upi";
      category = "Sales";
    } else if (/(cash\s*sale|sales?|bikri|galla|amkam|అమ్మకాలు|बिक्री)/i.test(lower)) {
      type = "sale_cash";
      category = "Sales";
    } else if (/(purchase|stock|maal|mandi|wholesale|kirana\s*stock|खरीद|కొనుగోలు)/i.test(lower)) {
      type = "purchase";
      category = "Stock";
    } else if (/(tea|chai|coffee|electricity|bijli|bill|rent|salary|delivery|kharcha|ఖర్చు|खर्च)/i.test(lower)) {
      type = "expense";
      category = "Operations";
    }
    drafts.push({
      type,
      amount,
      category,
      note: note[0].toUpperCase() + note.slice(1),
    });
  }
  return drafts;
}

/** Extract structured daybook entries via Groq (temperature 0, JSON mode) with local fallback and > 0 guards. */
export async function extractDaybookEntries(
  text: string,
  groqKey = process.env.GROQ_API_KEY?.trim() || "",
  transport = fetch,
): Promise<{ mode: "groq" | "local"; entries: DaybookDraft[] }> {
  const cleanText = text.trim().slice(0, 500);
  if (!cleanText) return { mode: "local", entries: [] };

  if (groqKey) {
    try {
      const response = await transport(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + groqKey,
            "Content-Type": "application/json",
          },
          signal: AbortSignal.timeout(15000),
          body: JSON.stringify({
            model: "openai/gpt-oss-20b",
            temperature: 0,
            response_format: { type: "json_object" },
            messages: [
              {
                role: "system",
                content:
                  "Extract kirana daily daybook entries in English, Hindi, Telugu or code-mixed speech. Return JSON {\"entries\":[{\"type\":\"sale_cash\"|\"sale_upi\"|\"expense\"|\"purchase\",\"amount\":number,\"category\":string,\"note\":string}]}. Use sale_cash for cash sales/bikri/galla, sale_upi for UPI/PhonePe/GPay/Paytm sales, expense for tea/electricity/rent/salaries/misc kharcha, and purchase for stock/wholesale purchases. Convert number words to positive whole-rupee integers. Never emit zero or negative amounts.",
              },
              { role: "user", content: cleanText },
            ],
          }),
        },
      );
      if (!response.ok) throw Error();
      const parsed = JSON.parse(
        (await response.json()).choices[0].message.content,
      );
      const rawList = Array.isArray(parsed?.entries) ? parsed.entries : [];
      const sanitized: DaybookDraft[] = [];
      for (const row of rawList.slice(0, 30)) {
        const type = row?.type as DaybookType;
        const amount = Number(row?.amount);
        const note = typeof row?.note === "string" ? row.note.trim().slice(0, 120) : "";
        const category =
          typeof row?.category === "string" ? row.category.trim().slice(0, 40) : "";
        if (!VALID_TYPES.has(type)) continue;
        if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 10000000) continue;
        sanitized.push({
          type,
          amount,
          category: category || (type.startsWith("sale_") ? "Sales" : type === "purchase" ? "Stock" : "Expense"),
          note: note || category || type,
        });
      }
      return { mode: "groq", entries: sanitized };
    } catch {
      /* Fall back cleanly to deterministic local extraction on network/rate-limit failure. */
    }
  }
  return { mode: "local", entries: parseDaybookLocal(cleanText) };
}

/**
 * Sync confirmed round revenue and Khata payments into Daybook without double counting:
 * 1. Each delivered/paid society buying round creates at most ONE entry (deterministic id `auto:round:<society>:<roundId>`).
 *    Any unpaid bill explicitly credited into Khata on that round (`id: "round:<society>:<roundId>:<flat>"`) is excluded
 *    from the round's immediate Daybook total so when the Khata debt is paid later it is never counted twice.
 * 2. Each Khata customer payment (`type === 'payment'` and not a credit reversal) creates at most ONE `sale_cash`
 *    entry (deterministic id `auto:khata:<customerId>:<entryId>`).
 * 3. Deterministic IDs paired with unique index `{ store_id, id }` guarantee repeated actions/syncs never duplicate entries.
 */
export async function syncAutoDaybookEntries(db: Db, storeId: string) {
  const daybook = db.collection<DaybookEntry & { store_id: string }>("daybookEntries");
  const societies = await db
    .collection<{ _id: string; room: Room }>("societies")
    .find({ "room.storeOwner": storeId })
    .toArray();
  const khataCustomers = await db
    .collection<Customer & { store_id: string }>("khataCustomers")
    .find({ store_id: storeId })
    .toArray();

  // Map round credits already tracked in Khata (`round:<societyCode>:<roundId>:<flat>`) to avoid counting credit as cash twice.
  const roundKhataCredits = new Map<string, number>();
  for (const cust of khataCustomers) {
    for (const entry of cust.entries) {
      if (entry.type === "credit" && entry.id.startsWith("round:")) {
        const parts = entry.id.split(":");
        if (parts.length >= 3) {
          const roundKey = `${parts[1]}:${parts[2]}`;
          roundKhataCredits.set(roundKey, (roundKhataCredits.get(roundKey) || 0) + entry.amount);
        }
      }
      if (entry.type === "payment" && entry.amount > 0 && !entry.corrects_entry_id) {
        const autoId = `auto:khata:${cust._id}:${entry.id}`;
        const doc: DaybookEntry & { store_id: string } = {
          id: autoId,
          store_id: storeId,
          type: "sale_cash",
          amount: entry.amount,
          category: "Khata payment",
          note: `${cust.name}${entry.note ? " · " + entry.note : ""}`,
          source: "khata",
          date: istDateKey(entry.created_at),
          created_at: entry.created_at,
          ...(cust.isDemo || entry.isDemo ? { isDemo: true } : {}),
        };
        await daybook.updateOne(
          { store_id: storeId, id: autoId },
          { $setOnInsert: doc },
          { upsert: true },
        );
      }
    }
  }

  const linked = societies.filter((s) => s.room.storeCode);
  const roomsToCheck = linked.length ? linked : societies;
  for (const { _id: code, room } of roomsToCheck) {
    for (const round of [room.round, ...(room.history || [])]) {
      const hasPaidTicket = Object.values(round.payments ?? {}).some((p) => p === "Paid");
      const eligible =
        round.status === "Packed" ||
        round.status === "Completed" ||
        (round.status === "Closed" && hasPaidTicket);
      if (!eligible || !round.orders) continue;

      const goods = round.catalog || room.shop.products;
      const c = compile(round.orders, round.rates, goods);
      const grossRevenue =
        c.flats.reduce((s, f) => s + c.bill(f.packs), 0) + extraBill(round.requests);
      const creditedToKhata = roundKhataCredits.get(`${code}:${round.id}`) || 0;
      const cashOrOnline = Math.max(0, grossRevenue - creditedToKhata);
      if (cashOrOnline <= 0) continue;

      const anyOnlinePaid = Object.entries(round.payments ?? {}).some(
        ([flat, status]) =>
          status === "Paid" && Boolean((room as { tickets?: Record<string, { created?: boolean }> }).tickets?.[`${round.id}-${flat}`]?.created),
      );
      const autoId = `auto:round:${code}:${round.id}`;
      const ts = round.closedAt || Date.now();
      const doc: DaybookEntry & { store_id: string } = {
        id: autoId,
        store_id: storeId,
        type: anyOnlinePaid ? "sale_upi" : "sale_cash",
        amount: cashOrOnline,
        category: "Society round",
        note: `${room.name} · Round #${round.id} (${round.title})`,
        source: "round",
        date: istDateKey(ts),
        created_at: ts,
        ...(room.isDemo || round.isDemo ? { isDemo: true } : {}),
      };
      await daybook.updateOne(
        { store_id: storeId, id: autoId },
        { $setOnInsert: doc },
        { upsert: true },
      );
    }
  }
}
