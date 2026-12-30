import type { Db } from "mongodb";
import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import type { Product } from "../frontend/src/catalog";
import type { Room } from "./room-api";
import { readBill } from "./bills";
import {billingEmail,mobile} from '../frontend/src/contacts'
import {enqueue} from './bill-delivery'
import {
  cleanProductPhrase,
  extract,
  isParserFragment,
  isValidProductName,
} from "./grocery";

const RESERVED_SLUGS = new Set(["api", "auth", "app", "join", "admin", "s", "healthz"]);

export type PublicCatalogueItem = {
  index: number;
  name: string;
  category: string;
  pack: number;
  unit: string;
  retail: number;
};

export type PublicOrderItem =
  | {
      kind: "matched";
      product: number;
      name: string;
      pack: number;
      unit: string;
      quantity: number;
      unitPrice: number;
      lineTotal: number;
    }
  | {
      kind: "requested";
      itemName: string;
      normalizedName: string;
      quantity: number;
      unit: "kg" | "L" | "pc";
      requestedQuantity: number;
      requestedUnit: string;
    };

export type PublicOrder = {
  whatsappConsent?:boolean;
  email?: string;
  preferred_language?: "hi" | "te" | "en";
  _id: string;
  store_id: string;
  slug: string;
  store: string;
  name: string;
  phone: string;
  flat: string;
  rawText: string;
  items: PublicOrderItem[];
  estimatedTotal: number;
  status: "New" | "Confirmed" | "Packed" | "Delivered" | "Declined";
  paid?: boolean;
  khataAdded?: boolean;
  isDemo?: boolean;
  created_at: number;
  updated_at: number;
};

/** Generate a clean URL slug from any kirana store name. */
export function slugifyStore(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 44);
  const candidate = slug.length >= 2 ? slug : "store";
  return RESERVED_SLUGS.has(candidate) ? `${candidate}-shop` : candidate;
}

/** Validate a custom editable store slug. */
export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,47}$/.test(slug) && !RESERVED_SLUGS.has(slug);
}

/** Strip merchant-private fields (costPrice, stock, internal tiers, words) from public catalogue responses. */
export function sanitizePublicCatalogue(products: Product[]): PublicCatalogueItem[] {
  return products
    .map((p, index) => ({ p, index }))
    .filter(({ p }) => p.active)
    .map(({ p, index }) => ({
      index,
      name: p.name,
      category: p.category,
      pack: p.pack,
      unit: p.unit,
      retail: p.retail,
    }));
}

/** Simple sliding-window in-memory rate limiter keyed by client IP. */
export function createRateLimiter(limit: number, windowMs = 60000) {
  const hits = new Map<string, number[]>();
  return function allow(ip: string, now = Date.now()): boolean {
    const key = ip || "local";
    const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 5000) hits.clear();
    return true;
  };
}

export function clientIp(req: IncomingMessage): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim().slice(0, 64);
  }
  return req.socket?.remoteAddress || "local";
}

/** Ensure a store has a persistent unique slug stored in merchantSettings. */
export async function ensureStoreSlug(
  db: Db,
  storeId: string,
  storeName: string,
): Promise<string> {
  const settings = db.collection<{ _id: string; slug?: string }>("merchantSettings");
  const existing = await settings.findOne({ _id: storeId }, { projection: { slug: 1 } });
  if (existing?.slug && isValidSlug(existing.slug)) return existing.slug;
  const base = slugifyStore(storeName);
  for (let n = 0; n < 50; n++) {
    const candidate = n === 0 ? base : `${base}-${n + 1}`;
    if (!isValidSlug(candidate)) continue;
    const conflict = await settings.findOne({ slug: candidate, _id: { $ne: storeId } });
    if (!conflict) {
      try {
        await settings.updateOne({ _id: storeId }, { $set: { slug: candidate } }, { upsert: true });
        return candidate;
      } catch {
        // Retry if another concurrent request claimed the candidate slug.
      }
    }
  }
  const fallback = `${base.slice(0, 36)}-${storeId.slice(0, 8).toLowerCase()}`;
  await settings.updateOne({ _id: storeId }, { $set: { slug: fallback } }, { upsert: true });
  return fallback;
}

/** Resolve a store room by public slug without exposing any society member or Khata data. */
export async function findStoreBySlug(
  db: Db,
  slugInput: string,
): Promise<{ storeId: string; slug: string; room: Room } | null> {
  const slug = slugInput.trim().toLowerCase();
  if (!isValidSlug(slug)) return null;
  const settings = db.collection<{ _id: string; slug?: string }>("merchantSettings");
  const societies = db.collection<{ _id: string; room: Room }>("societies");
  const settingDoc = await settings.findOne({ slug });
  if (settingDoc) {
    const master =
      (await societies.findOne({ "room.storeOwner": settingDoc._id, "room.storeCode": { $exists: false } })) ??
      (await societies.findOne({ "room.storeOwner": settingDoc._id }));
    if (master?.room) return { storeId: settingDoc._id, slug, room: master.room };
  }
  const candidates = await societies
    .find({ "room.storeOwner": { $exists: true }, "room.storeCode": { $exists: false } })
    .toArray();
  for (const row of candidates) {
    if (row.room.storeOwner && slugifyStore(row.room.store) === slug) {
      const assigned = await ensureStoreSlug(db, row.room.storeOwner, row.room.store);
      if (assigned === slug) return { storeId: row.room.storeOwner, slug, room: row.room };
    }
  }
  return null;
}

const allowRead = createRateLimiter(60);
const allowBill = createRateLimiter(30);
const allowExtract = createRateLimiter(20);
const allowSubmit = createRateLimiter(10);

/** Handle unauthenticated public store endpoints (/api/public) with strict privacy and validation. */
export async function publicStoreApi(
  req: IncomingMessage,
  res: ServerResponse,
  db: Db,
) {
  function reply(status: number, data: unknown) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  }
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length >= 8000) return reply(413, { error: "Request too large." });
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, { error: "Invalid request." });
  }
  const ip = clientIp(req);
  const clean = (v: unknown, max: number) =>
    typeof v === "string" ? v.trim().slice(0, max) : "";
  const action = clean(body?.action, 20);
  if (action === "bill") {
    res.setHeader("Cache-Control", "private, no-store");
    if (!allowBill(ip)) return reply(429, { error: "Wait a minute before trying again." });
    const bill = await readBill(db, body.token);
    return bill ? reply(200, bill) : reply(404, { error: "Bill unavailable." });
  }
  const slug = clean(body.slug, 60).toLowerCase();

  if (action === "store") {
    if (!allowRead(ip)) return reply(429, { error: "Too many requests. Please wait a minute." });
    const found = await findStoreBySlug(db, slug);
    if (!found) return reply(404, { error: "Store not found." });
    const { room } = found;
    return reply(200, {
      slug: found.slug,
      store: room.store,
      description: room.shop.description,
      hours: room.shop.hours,
      open: room.shop.open,
      items: sanitizePublicCatalogue(room.shop.products),
    });
  }

  if (action === "extract") {
    if (!allowExtract(ip)) return reply(429, { error: "Please wait a minute before trying again." });
    const text = clean(body.text, 500);
    if (!text) return reply(400, { error: "Type or speak your grocery list first." });
    const found = await findStoreBySlug(db, slug);
    if (!found) return reply(404, { error: "Store not found." });
    if (!found.room.shop.open) return reply(409, { error: "Store orders are currently paused." });
    const goods = found.room.shop.products;
    const result = await extract(text, process.env.GROQ_API_KEY?.trim() || "", fetch, goods);
    type PublicDraftItem = PublicOrderItem & {
      issue?: string;
      candidates?: PublicCatalogueItem[];
      source: string;
    };
    const items = result.items.flatMap((m): PublicDraftItem[] => {
      if (m.product >= 0 && goods[m.product]?.active) {
        const g = goods[m.product];
        const qty = m.packs > 0 ? m.packs : m.quantity && g.pack === 1 ? m.quantity : 1;
        return [
          {
            kind: "matched" as const,
            product: m.product,
            name: g.name,
            pack: g.pack,
            unit: g.unit,
            quantity: qty,
            unitPrice: g.retail,
            lineTotal: Math.round(qty * g.retail),
            issue: m.issue,
            candidates: m.candidates
              ?.filter((cid) => goods[cid]?.active)
              .map((cid) => ({
                index: cid,
                name: goods[cid].name,
                category: goods[cid].category,
                pack: goods[cid].pack,
                unit: goods[cid].unit,
                retail: goods[cid].retail,
              })),
            source: m.source,
          },
        ];
      }
      if (m.product < 0 && m.itemName && !isParserFragment(m.itemName) && isValidProductName(m.itemName)) {
        return [
          {
            kind: "requested" as const,
            itemName: m.itemName,
            normalizedName: m.normalizedName || cleanProductPhrase(m.itemName),
            quantity: m.quantity || 1,
            unit: (m.unit || "pc") as "kg" | "L" | "pc",
            requestedQuantity: m.requestedQuantity || 1,
            requestedUnit: m.requestedUnit || m.unit || "pc",
            source: m.source,
          },
        ];
      }
      return [];
    });
    return reply(200, { mode: result.mode, items });
  }

  if (action === "submit") {
    if (!allowSubmit(ip)) return reply(429, { error: "Too many orders placed. Please wait a minute." });
    const found = await findStoreBySlug(db, slug);
    if (!found) return reply(404, { error: "Store not found." });
    if (!found.room.shop.open) return reply(409, { error: "Store orders are currently paused." });

    const name = clean(body.name, 80);
    const phone = mobile(body.phone);
    const email=billingEmail(body.email)
    if(body.email&&!email)return reply(400,{error:"Please enter a valid email address."})
    const flat = clean(body.flat, 80);
    const rawText = clean(body.text, 500);
    if (!name) return reply(400, { error: "Enter your name." });
    if (!/^\+?\d{10,15}$/.test(phone)) return reply(400, { error: "Enter a valid 10-digit phone number." });
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > 40) {
      return reply(400, { error: "Review at least one item before placing your order." });
    }

    const goods = found.room.shop.products;
    const verified: PublicOrderItem[] = [];
    for (const rawItem of body.items) {
      if (!rawItem || typeof rawItem !== "object") continue;
      const item = rawItem as Record<string, unknown>;
      if (item.kind === "matched") {
        const idx = Number(item.product);
        const qty = Number(item.quantity);
        const g = Number.isInteger(idx) ? goods[idx] : undefined;
        if (
          !g ||
          !g.active ||
          !Number.isFinite(qty) ||
          qty <= 0 ||
          qty > 1000 ||
          Math.round(qty * 1000) !== Number((qty * 1000).toFixed(0))
        ) {
          return reply(400, { error: "Invalid item or quantity in order." });
        }
        const quantity = Number(qty.toFixed(3));
        verified.push({
          kind: "matched",
          product: idx,
          name: g.name,
          pack: g.pack,
          unit: g.unit,
          quantity,
          unitPrice: g.retail,
          lineTotal: Math.round(quantity * g.retail),
        });
      } else if (item.kind === "requested") {
        const cleaned = cleanProductPhrase(clean(item.itemName, 50));
        if (!cleaned || isParserFragment(cleaned) || !isValidProductName(cleaned)) {
          return reply(400, { error: "Check the requested item names." });
        }
        const itemName = cleaned
          .split(/\s+/)
          .map((w) => w[0].toUpperCase() + w.slice(1))
          .join(" ");
        const unit = ["kg", "L", "pc"].includes(String(item.unit))
          ? (String(item.unit) as "kg" | "L" | "pc")
          : "pc";
        const quantity = Number(item.quantity);
        const requestedQuantity = Number(item.requestedQuantity || item.quantity);
        const requestedUnit = clean(item.requestedUnit, 16) || unit;
        if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1000 || !Number.isFinite(requestedQuantity) || requestedQuantity <= 0) {
          return reply(400, { error: "Check the requested item quantities." });
        }
        verified.push({
          kind: "requested",
          itemName,
          normalizedName: cleanProductPhrase(clean(item.normalizedName, 50) || itemName),
          quantity: Number(quantity.toFixed(3)),
          unit,
          requestedQuantity: Number(requestedQuantity.toFixed(3)),
          requestedUnit,
        });
      }
    }
    if (!verified.length) return reply(400, { error: "Add at least one valid item." });

    const estimatedTotal = verified.reduce(
      (sum, row) => sum + (row.kind === "matched" ? row.lineTotal : 0),
      0,
    );
    const now = Date.now();
    const order: PublicOrder = {
      _id: randomUUID(),
      store_id: found.storeId,
      preferred_language: body.language === "hi" || body.language === "te" ? body.language : "en",
      slug: found.slug,
      store: found.room.store,
      name,
      phone,
      email,
      whatsappConsent:body.whatsappConsent===true,
      flat,
      rawText,
      items: verified,
      estimatedTotal,
      status: "New",
      paid: false,
      khataAdded: false,
      created_at: now,
      updated_at: now,
    };
    await db.collection<PublicOrder>("publicOrders").insertOne(order);
    try{await enqueue(db,found.storeId,{kind:'order',id:order._id})}catch{
      console.error('Could not queue store order receipt')
    }
    return reply(201, {
      id: order._id,
      store: order.store,
      status: order.status,
      estimatedTotal: order.estimatedTotal,
      items: order.items,
      created_at: order.created_at,
    });
  }

  return reply(400, { error: "Unknown action." });
}
