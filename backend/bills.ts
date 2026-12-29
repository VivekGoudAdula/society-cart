import { createHash, randomBytes } from "node:crypto";
import type { Db } from "mongodb";
import type { Room } from "./room-api";
import type { PublicOrder } from "./public-store";
import type { Customer } from "../frontend/src/ledger";
import type {
  Bill,
  BillChoice,
  BillLine,
  BillRef,
} from "../frontend/src/billModel";
import { compile } from "../frontend/src/buying";

type Link = { _id: string; store_id: string; ref: BillRef; token: string };
type Contact = {
  phone?: string;
  email?: string;
  preferred_language?: string;
  account?: string;
};
type Source = { ref: BillRef; label: string; contact: Contact; bill: Bill };
const digest = (fields: unknown[]) =>
  createHash("sha256").update(JSON.stringify(fields)).digest("hex");
const lang = (v: unknown) => (v === "hi" || v === "te" ? v : "en");
const links = (db: Db) => db.collection<Link>("billLinks");

// Rebuild from the owner's records on every read. Payment changes take effect on
// existing links and deleting the source removes access, even for a saved URL.
async function sources(db: Db, store_id: string, only?: BillRef) {
  const result: Source[] = [];
  const societies = db.collection<{ _id: string; room: Room }>("societies");
  const store = { "room.storeOwner": store_id };
  const settings = await db
    .collection<{ _id: string; upi?: string }>("merchantSettings")
    .findOne({ _id: store_id });
  function add(
    ref: BillRef,
    shop: string,
    date: number,
    name: string,
    flat: string,
    lines: BillLine[],
    paid: boolean | number,
    contact: Contact,
    identity: string,
    options: {
      savings?: number;
      entry?: Bill["entry"];
      declined?: boolean;
      society?: string;
    } = {},
  ) {
    const total = lines.reduce((sum, line) => sum + (line.amount ?? 0), 0);
    const received = typeof paid === "number" ? paid : paid ? total : 0;
    const number =
      "SC-" +
      digest([store_id, ref, date, identity]).slice(0, 12).toUpperCase();
    const bill: Bill = {
      number,
      shop,
      date,
      name,
      flat,
      lines,
      total,
      savings: options.savings || 0,
      paid: received,
      due: options.declined ? 0 : total - received,
      declined: options.declined,
      entry: options.entry,
      upi: settings?.upi || "",
      language: lang(contact.preferred_language),
    };
    result.push({
      ref,
      bill,
      contact,
      label: [
        options.society,
        ref.kind === "flat" ? "#" + ref.round : "",
        name,
        flat,
      ]
        .filter(Boolean)
        .join(" · "),
    });
  }
  if (!only || only.kind === "flat") {
    const spaces = await societies
      .find({ ...store, ...(only ? { _id: only.id } : {}) })
      .toArray();
    for (const { _id, room } of spaces) {
      for (const r of [room.round, ...room.history]) {
        if (r.status === "Open" || (only && only.round !== r.id)) continue;
        const goods = r.catalog ?? room.shop.products;
        const c = compile(r.orders ?? [], r.rates, goods);
        const extras = (r.requests ?? []).filter(
          (q) => q.status === "confirmed" && q.productIndex === undefined,
        );
        const flats = new Set([
          ...c.flats.map((o) => o.flat),
          ...extras.map((q) => q.flat),
        ]);
        for (const flat of flats) {
          if (only && only.flat !== flat) continue;
          const paid = r.payments?.[flat] === "Paid";
          if (
            !paid &&
            r.status !== "Packed" &&
            r.status !== "Completed" &&
            !r.collected?.includes(flat)
          )
            continue;
          const packs = c.flats.find((o) => o.flat === flat)?.packs ?? [];
          const lines: BillLine[] = goods.flatMap((g, i) =>
            packs[i] > 0
              ? [
                  {
                    name: g.name + " (" + g.pack + " " + g.unit + ")",
                    qty: String(packs[i]),
                    rate: c.rates[i],
                    amount: Math.round(packs[i] * c.rates[i]),
                  },
                ]
              : [],
          );
          for (const q of extras.filter((q) => q.flat === flat)) {
            lines.push({
              name: q.itemName,
              qty: q.quantity + " " + q.unit,
              rate: q.unitPrice ?? 0,
              amount: Math.round(q.quantity * (q.unitPrice ?? 0)),
            });
          }
          const recipients =
            room.billRecipients?.[r.id] ??
            (r === room.round ? room.members : []);
          const member = recipients.find((m) => m.flat === flat);
          add(
            { kind: "flat", id: _id, round: r.id, flat },
            r.store || room.store,
            r.closedAt || r.deadline,
            member?.name || "",
            flat,
            lines,
            paid,
            { account: member?.account },
            member?.account || member?.name || flat,
            { savings: c.saved(packs), society: room.name },
          );
        }
      }
    }
  }
  if (!only || only.kind === "order") {
    const orders = await db
      .collection<PublicOrder & Contact>("publicOrders")
      .find({ store_id, ...(only ? { _id: only.id } : {}) })
      .toArray();
    for (const order of orders) {
      const lines = order.items.map((i) =>
        i.kind === "matched"
          ? {
              name: i.name + " (" + i.pack + " " + i.unit + ")",
              qty: String(i.quantity),
              rate: i.unitPrice,
              amount: i.lineTotal,
            }
          : {
              name: i.itemName,
              qty: i.requestedQuantity + " " + i.requestedUnit,
              rate: null,
              amount: null,
            },
      );
      add(
        { kind: "order", id: order._id },
        order.store,
        order.created_at,
        order.name,
        order.flat,
        lines,
        !!order.paid,
        {
          phone: order.phone,
          email: order.email,
          preferred_language: order.preferred_language,
        },
        order._id,
        { declined: order.status === "Declined" },
      );
    }
  }
  if (!only || only.kind === "entry") {
    const master =
      (await societies.findOne(
        { ...store, "room.storeCode": { $exists: false } },
        { projection: { "room.store": 1 } },
      )) ??
      (await societies.findOne(store, { projection: { "room.store": 1 } }));
    const customers = await db
      .collection<Customer & Contact & { store_id: string }>("khataCustomers")
      .find({ store_id, ...(only ? { "entries.id": only.id } : {}) })
      .toArray();
    for (const c of customers) {
      let remaining = c.entries.reduce(
        (n, e) => n + (e.type === "payment" ? e.amount : 0),
        0,
      );
      for (const e of [...c.entries].sort(
        (a, b) => a.created_at - b.created_at,
      )) {
        const paid =
          e.type === "payment" ? e.amount : Math.min(e.amount, remaining);
        if (e.type === "credit") remaining -= paid;
        if (only && only.id !== e.id) continue;
        // Notes are private, even for a single ledger entry.
        add(
          { kind: "entry", id: e.id },
          master?.room.store || "Society Cart",
          e.created_at,
          c.name,
          c.flat,
          [{ name: "", qty: "1", rate: e.amount, amount: e.amount }],
          paid,
          {
            phone: c.phone,
            email: c.email,
            preferred_language: c.preferred_language,
          },
          c._id,
          { entry: e.type },
        );
      }
    }
  }
  return result;
}

export async function billChoices(
  db: Db,
  owner: string,
): Promise<BillChoice[]> {
  return (await sources(db, owner))
    .map(({ ref, bill, label }) => ({
      ref,
      label,
      date: bill.date,
      total: bill.total,
      entry: bill.entry,
    }))
    .sort((a, b) => b.date - a.date);
}

export async function issueBill(db: Db, store_id: string, ref: BillRef) {
  if (
    !ref ||
    typeof ref.id !== "string" ||
    !["flat", "order", "entry"].includes(ref.kind)
  )
    return null;
  if (
    ref.kind === "flat" &&
    (!Number.isSafeInteger(ref.round) || typeof ref.flat !== "string")
  )
    return null;
  const [source] = await sources(db, store_id, ref);
  if (!source) return null;
  const { bill, contact } = source;
  if (contact.account) {
    const user = await db
      .collection<{ _id: string; email: string; role: string }>("users")
      .findOne(
        { _id: contact.account, role: "resident" },
        { projection: { email: 1 } },
      );
    if (user?.email.includes("@")) contact.email = user.email;
    else if (user) contact.phone = user.email;
  }
  const _id = digest([store_id, bill.number]);
  const link = await links(db).findOneAndUpdate(
    { _id, store_id },
    {
      $setOnInsert: { ref: source.ref, token: randomBytes(24).toString("hex") },
    },
    { upsert: true, returnDocument: "after" },
  );
  return {
    bill,
    token: link!.token,
    phone: contact.phone || "",
    email: contact.email || "",
  };
}

export async function readBill(db: Db, token: unknown) {
  if (typeof token !== "string" || !/^[a-f0-9]{48}$/.test(token)) return null;
  const link = await links(db).findOne({ token });
  if (!link) return null;
  const [source] = await sources(db, link.store_id, link.ref);
  if (!source || digest([link.store_id, source.bill.number]) !== link._id)
    return null;
  return source.bill;
}

export async function revokeBill(db: Db, store_id: string, token: unknown) {
  if (typeof token !== "string") return false;
  return (await links(db).deleteOne({ store_id, token })).deletedCount === 1;
}
