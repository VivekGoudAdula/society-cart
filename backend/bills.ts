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
import { billingEmail, mobile } from "../frontend/src/contacts";
import { billDate, delivery, printable } from "../frontend/src/billLanguage";

type Link = { _id: string; store_id: string; ref: BillRef; token: string; contact?:Contact };
type Contact = {
  phone?: string;
  email?: string;
  preferred_language?: string;
  account?: string;
  whatsappConsent?:boolean;
};
export type Source = { ref: BillRef; label: string; contact: Contact; bill: Bill };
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
  if(only?.kind==='receipt'){
    const saved=await db.collection<{_id:string;store_id:string;source:Source}>('orderReceipts')
      .findOne({_id:only.id,store_id})
    return saved?[saved.source]:[]
  }
  if(!only){
    const receipts=await db.collection<{_id:string;store_id:string;source:Source}>('orderReceipts').find({store_id}).toArray()
    result.push(...receipts.map(r=>r.source))
  }
  if (!only || only.kind === "flat") {
    const spaces = await societies
      .find({ ...store, ...(only ? { _id: only.id } : {}) })
      .toArray();
    // Khata contacts belong to the merchant. Match a flat only when it
    // identifies one linked society and one customer for this store.
    const allSpaces = only ? await societies.find(store).toArray() : spaces;
    const customers = await db.collection<Customer & {store_id:string}>('khataCustomers')
      .find({store_id},{projection:{name:1,flat:1,phone:1,email:1,preferred_language:1,whatsappConsent:1}}).toArray();
    const normalizeFlat=(v:string)=>(v||'').toUpperCase().replace(/[\s-]/g,'');
    const normalizeName=(v:string)=>(v||'').normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g,' ');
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
          // Older snapshots may predate account IDs. Only reconnect a matching
          // named member in the current round. Never infer historical ownership
          // from a flat number alone.
          const current = r===room.round && member && !member.account
            ? room.members.find(m=>m.flat===flat && m.name===member.name) : undefined;
          const name=member?.name || (r===room.round?room.members.find(m=>m.flat===flat)?.name:'') || '';
          const flatKey=normalizeFlat(flat);
          const uniqueSociety=allSpaces.filter(s=>s.room.members.some(m=>normalizeFlat(m.flat)===flatKey)).length===1;
          const matches=customers.filter(c=>normalizeFlat(c.flat)===flatKey &&
            (!name || normalizeName(c.name)===normalizeName(name)));
          const namedMatches=name?customers.filter(c=>!c.flat && normalizeName(c.name)===normalizeName(name)):[];
          const uniqueName=name && allSpaces.reduce((n,s)=>n+s.room.members.filter(m=>normalizeName(m.name)===normalizeName(name)).length,0)===1;
          const khata=uniqueSociety && matches.length===1 ? matches[0] :
            uniqueName && namedMatches.length===1 ? namedMatches[0] : undefined;
          add(
            { kind: "flat", id: _id, round: r.id, flat },
            r.store || room.store,
            r.closedAt || r.deadline,
            name,
            flat,
            lines,
            paid,
            { account: member?.account || current?.account, phone:khata?.phone, email:khata?.email,
              preferred_language:khata?.preferred_language,whatsappConsent:khata?.whatsappConsent },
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
          whatsappConsent:order.whatsappConsent,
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
            whatsappConsent:c.whatsappConsent,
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
  const rows=await sources(db,owner)
  const spaces=await db.collection<{_id:string;room:Room}>('societies').find({'room.storeOwner':owner},{projection:{'room.name':1}}).toArray()
  const jobs=await db.collection<{key:string;channel:string;status:string;store_id:string}>('billDeliveryJobs').find({store_id:owner}).toArray()
  return (await Promise.all(rows.map(async({ ref, bill, label,contact }) => {
    const recipient=await contacts(db,contact)
    const key=digest([ref])
    const delivery=Object.fromEntries(jobs.filter(j=>j.key===key).map(j=>[j.channel,j.status]))
    return {
      ref,
      label,
      date: bill.date,
      total: bill.total,
      entry: bill.entry,
      apartment:ref.kind==='flat'?spaces.find(s=>s._id===ref.id)?.room.name:label,
      phone:recipient.phone,email:recipient.email,delivery,
    }
  })))
    .sort((a, b) => b.date - a.date);
}

export async function issueBill(db: Db, store_id: string, ref: BillRef) {
  if (
    !ref ||
    typeof ref.id !== "string" ||
    !["flat", "order", "entry", "receipt"].includes(ref.kind)
  )
    return null;
  if (
    ref.kind === "flat" &&
    (!Number.isSafeInteger(ref.round) || typeof ref.flat !== "string")
  )
    return null;
  const [source] = await sources(db, store_id, ref);
  if (!source) return null;
  const { bill } = source;
  const recipient = await contacts(db, source.contact);
  const _id = digest([store_id, bill.number]);
  const link = await links(db).findOneAndUpdate(
    { _id, store_id },
    {
      $setOnInsert: { ref: source.ref, token: randomBytes(24).toString("hex") },
    },
    { upsert: true, returnDocument: "after" },
  );
  const saved=link!.contact
  return { bill, token: link!.token, ...recipient,
    ...(saved?.phone?{phone:mobile(saved.phone)}:{}),
    ...(saved?.email?{email:billingEmail(saved.email)}:{}) };
}

export async function saveBillContact(db:Db,store_id:string,token:unknown,phone:unknown,email:unknown){
  if(typeof token!=='string'||!/^[a-f0-9]{48}$/.test(token))return false
  const p=mobile(phone),e=billingEmail(email)
  if(!p || (email&&!e))return false
  const link=await links(db).findOne({store_id,token})
  if(!link)return false
  const [source]=await sources(db,store_id,link.ref)
  if(!source||digest([store_id,source.bill.number])!==link._id)return false
  return (await links(db).updateOne({_id:link._id,store_id,token},{$set:{contact:{phone:p,email:e}}})).matchedCount===1
}

export async function contacts(db: Db, contact: Contact) {
  if (contact.account) {
    const user = await db
      .collection<{
        _id: string;
        email: string;
        role: string;
        phone?: string;
        billingEmail?: string;
        whatsappConsent?:boolean;
      }>("users")
      .findOne(
        { _id: contact.account, role: "resident" },
        { projection: { email: 1, phone: 1, billingEmail: 1, whatsappConsent:1 } },
      );
    return {
      email: billingEmail(user?.billingEmail || user?.email) || billingEmail(contact.email),
      phone: mobile(contact.phone) || mobile(user?.phone || user?.email),
      whatsappConsent:contact.whatsappConsent || user?.whatsappConsent || false,
    };
  }
  return { email: billingEmail(contact.email), phone: mobile(contact.phone),whatsappConsent:!!contact.whatsappConsent };
}

export async function deliveryContact(db:Db,owner:string,ref:BillRef){
  const [source]=await sources(db,owner,ref)
  return source?contacts(db,source.contact):null
}

// Resolve the recipient and PDF fields from a still-active, store-owned link.
// The request cannot set a destination, attachment, message, or amount.
export async function emailPayload(
  db: Db,
  store_id: string,
  token: unknown,
  expected: unknown,
) {
  if (typeof token !== "string" || !/^[a-f0-9]{48}$/.test(token)) return null;
  const link = await links(db).findOne({ store_id, token });
  if (!link) return null;
  const [source] = await sources(db, store_id, link.ref);
  if (!source || digest([store_id, source.bill.number]) !== link._id)
    return null;
  const { bill } = source;
  const contact = {...await contacts(db, source.contact), ...link.contact};
  if (!contact.email || contact.email !== expected) return null;
  const limits = db.collection<{ _id: string; expires: Date; count: number }>(
    "billEmailLimits",
  );
  const now = Date.now();
  for (const [key, period, max] of [
    [contact.email, 60000, 1],
    [store_id, 3600000, 40],
    ["global", 3600000, 150],
  ] as const) {
    const _id = digest([key, period, Math.floor(now / period)]);
    const result = await limits.findOneAndUpdate(
      { _id },
      {
        $inc: { count: 1 },
        $setOnInsert: { expires: new Date(now + period * 2) },
      },
      { upsert: true, returnDocument: "after" },
    );
    if (!result || result.count > max) return "limited";
  }
  const { subject, message } = delivery(
    { bill, token, ...contact },
    process.env.SC_ORIGIN || "https://societycart-bimtech.vercel.app",
  );
  return {
    to: contact.email,
    subject,
    message,
    number: bill.number,
    date: billDate(bill.date),
    shop: bill.shop,
    upi: bill.upi,
    ...printable(bill),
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
