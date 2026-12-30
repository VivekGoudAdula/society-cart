import { migrate, merchant } from "./store";
import {
  EXTRA_KIRANA_ITEMS,
  formatDualPrice,
  initialShop,
  productBase,
  toBaseRate,
  toPackRate,
  type Shop,
} from "../frontend/src/catalog";
import { first, manage, refresh } from "./rounds";
import { tierProgress, type BuyingRound, type UnlistedRequest } from "../frontend/src/buying";
import { randomUUID, randomBytes } from "node:crypto";
import { sample, sum } from "../frontend/src/round";
import { cleanProductPhrase, extract, isParserFragment, isValidProductName } from "./grocery";
import { dirname, join } from "node:path";
import { credentials, paymentFor, ticket, sandbox } from "./cashfree";
import type { IncomingMessage, ServerResponse } from "node:http";

type Member = {
  name: string;
  flat: string;
  packs: number[];
  token: string;
  account?: string;
  coordinator?: boolean;
  merchant?: boolean;
  approved?: boolean;
};
export type Room = {
  billRecipients?: Record<number, {flat:string;name:string;account?:string}[]>;
  isDemo?: boolean;
  storeOwner?: string;
  storeCode?: string;
  sharedInventory?: boolean;
  tickets?: Record<string, ReturnType<typeof ticket> & { created?: boolean }>;
  rehearsal?: boolean;
  shop: Shop;
  round: BuyingRound;
  history: BuyingRound[];
  name: string;
  store: string;
  packed: boolean;
  version: number;
  members: Member[];
  messages: { flat: string; name: string; text: string; time: number }[];
};
const clean = (v: unknown, max = 48) =>
  typeof v === "string" && v.trim().length <= max ? v.trim() : "";
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
function createRoom(name: string, store: string): Room {
  return {
    round: first(),
    shop: initialShop(),
    history: [],
    name,
    store,
    version: 0,
    packed: false,
    members: [],
    messages: [],
  };
}
export interface RoomStore {
  load(code: string): Promise<Room | undefined>;
  save(code: string, room: Room, create?: boolean): Promise<boolean>;
  seed?(room: Room): void;
  linked?(code:string):Promise<{code:string;room:Room}[]>;
  transaction?<T>(fn:()=>Promise<T>):Promise<T>;
}
export function roomApi(
  path: string,
  db: RoomStore,
  gateway = sandbox,
  getKeys = credentials,
  rawDb?:import('mongodb').Db,
) {
  const database = !db.seed;
  async function persist(code: string, room: Room, create = false) {
    check(
      await db.save(code, room, create),
      "Another order updated this society. Refresh and retry.",
    );
  }
  async function payment(
    code: string,
    room: Room,
    flat: string,
    start: boolean,
  ) {
    const keys = getKeys(join(dirname(path), ".env"));
    const amount = paymentFor(room.round, flat);
    const id = room.round.id;
    const ref = id + "-" + flat;
    let t = room.tickets?.[ref];
    const status = room.round.payments?.[flat];
    if (status === "Paid") return { status };
    if (!t || !status || status === "Expired") {
      check(start, "Start a sandbox payment first.");
      t = ticket(amount);
      room.tickets = { ...room.tickets, [ref]: t };
      room.round.payments = { ...room.round.payments, [flat]: "Pending" };
      room.version++;
      await persist(code, room);
    }
    check(t.amount === amount, "This bill changed. Refresh before paying.");
    const result = await gateway(keys, t, !t.created);
    // Reload after I/O so concurrent pickups, chat and other checkouts survive.
    const current = await db.load(code);
    check(current, "Society unavailable.");
    const latest = current.tickets?.[ref];
    const round = [current.round, ...current.history].find((r) => r.id === id);
    check(
      round && latest?.id === t.id && paymentFor(round, flat) === amount,
      "Checkout changed. Refresh the bill.",
    );
    if (round.payments?.[flat] === "Paid") return { status: "Paid" };
    current.tickets = { ...current.tickets, [ref]: { ...t, created: true } };
    round.payments = { ...round.payments, [flat]: result.status };
    current.version++;
    await persist(code, current);
    return start ? result : { status: result.status };
  }
  const demo = createRoom("Greenview Heights", "Sharma Kirana");
  demo.members = sample.map(({ flat, packs }, i) => ({
    flat,
    packs,
    token: randomUUID(),
    name: ["Priya", "Arjun", "Meera"][i] || "Neighbour",
  }));
  demo.messages = [
    "Welcome! Post your grocery lists here or use the private bag in Shop.",
    "5 kg rice, 2 kg atta",
    "Can we collect our bags at the main gate?",
    "Yes, the store will pack each flat separately.",
  ].map((text, i) => ({
    name: demo.members[i % 3].name,
    flat: demo.members[i % 3].flat,
    text,
    time: Date.now() - (4 - i) * 60000,
  }));
  db.seed?.(demo);
  const limits = new Map<string, number[]>();
  async function handle(body: any, account?: string, accountRole?:string) {
    let { action } = body;
    const practice = database && action === "rehearse";
    if(practice) check(false, "Practice accounts are unavailable.");
    if (practice) {
      action = "create";
      body = {
        society: "Maple Grove · Demo",
        store: "Anand Kirana",
        name: "Asha",
        flat: "A-110",
      };
    }
    const token = database ? account : body.token;
    if (database) check(account, "Sign in first.");
    let code = clean(body.code, 12).toUpperCase();
    let room: Room;
    let master:Room|undefined;
    let masterCode='';
    let otherReserved:number[]=[];
    let linkedRooms: { code: string; room: Room }[] = [];
    if (action === "create") {
      code = randomBytes(database ? 6 : 4)
        .toString("hex")
        .toUpperCase();
      room = createRoom(clean(body.society), clean(body.store));
      if (practice) {
        room.rehearsal = true;
        room.members = [
          "Priya",
          "Arun",
          "Meera",
          "Dev",
          "Ravi",
          "Anu",
          "Isha",
          "Hari",
          "Kavya",
        ].map((name, i) => ({
          name,
          flat: "A-" + (101 + i),
          token: randomUUID(),
          account: "sample-" + randomUUID(),
          packs: room.shop.products.map((_, index) => (index < 2 ? 1 : 0)),
        }));
        room.messages = [
          {
            name: "Priya",
            flat: "A-101",
            text: "One more bag of rice and we all get the lower price!",
            time: Date.now(),
          },
        ];
      }
      check(room.name && room.store, "Enter a society and kirana name.");
    } else {
      const stored = await db.load(code);
      check(stored, "Society not found. Check the invite code.");
      room = stored;
      if (room.rehearsal)
        check(
          !["join", "assignMerchant", "checkout", "verifyPayment"].includes(
            action,
          ),
          "Unavailable in a private demo.",
        );
    }
    if(database && db.linked && (room.storeCode || room.storeOwner)){
      masterCode=room.storeCode || code;
      master=room.storeCode ? await db.load(masterCode) : room;
      check(master && !master.storeCode && master.storeOwner===room.storeOwner,"Linked store is unavailable.");
      const linked=await db.linked(masterCode);
      linkedRooms = linked;
      for(const entry of linked){
        if(!entry.room.sharedInventory){
          check(JSON.stringify(entry.room.shop)===JSON.stringify(master.shop),
            "Store and society catalogues differ. Reconcile them before enabling shared inventory.");
          if(db.transaction && ["linkStore","order","product","stock","profile","pack","newRound","removeMember"].includes(action)){
            if(entry.code===code) room.sharedInventory=true;
            else {
              entry.room.sharedInventory=true;
              entry.room.version++;
              await persist(entry.code,entry.room);
            }
          }
        }
      }
      otherReserved=master.shop.products.map((_,i)=>sum(linked.filter(entry=>entry.code!==code && !entry.room.packed).flatMap(entry=>entry.room.members.map(m=>m.packs[i]||0))));
      if(room.storeCode){
        room.shop=structuredClone(master.shop);
        room.store=master.store;
        room.members.forEach(m=>{m.packs=room.shop.products.map((_,i)=>m.packs[i]||0)});
      }
    }
    const migrated = migrate(room);
    const goods = room.shop.products;
    if (refresh(room) || migrated) {
      room.version++;
      await persist(code, room);
    }
    let me = room.members.find((m) =>
      database ? m.account === account : m.token === token,
    );
    if (action === "join" || action === "create") {
      check(!database || !me, "You already belong to this society.");
      const name = clean(body.name, 32),
        flat = clean(body.flat, 14).toUpperCase().replace(/\s/g, "");
      check(
        name && /^[A-Z0-9][A-Z0-9-]*$/.test(flat),
        "Enter your name and flat number, such as D-301.",
      );
      check(
        !room.members.some(
          (m) => m.flat.replaceAll("-", "") === flat.replaceAll("-", ""),
        ),
        "That flat has already joined. Use a different flat or return to your saved profile.",
      );
      me = { name, flat, token: randomUUID(), packs: goods.map(() => 0) };
      if (database)
        Object.assign(me, {
          account,
          coordinator: action === "create",
          approved: action === "create",
          merchant: !!practice,
        });
      room.members.push(me);
    }
    check(me, "Join this society first.");
    if (database) {
      // A second tab can switch accounts between rendering a bag and submitting it.
      if (body.token !== undefined && action !== "join" && action !== "create")
        check(me.token === body.token, "Access denied.");
      const shared = [
        "create",
        "join",
        "read",
        "chat",
        "order",
        "addUnlisted",
        "acknowledgeRequests",
        "checkout",
        "verifyPayment",
        "extract",
      ];
      const store = [
        "stock",
        "profile",
        "product",
        "seedCatalogue",
        "checkBag",
        "pack",
        "closeRound",
        "resolveUnlisted",
      ];
      const admin = [
        "plan",
        "discardPlan",
        "newRound",
        "editRound",
        "closeRound",
        "reopen",
        "collect",
        "finish",
        "markPaid",
        "removeMember",
        "approveMember",
        "linkStore",
      ];
      const role = accountRole;
      const residentActions = [
        "order",
        "addUnlisted",
        "acknowledgeRequests",
        "checkout",
        "verifyPayment",
        "extract",
      ];
      check(
        !residentActions.includes(action) || role === "resident",
        "Access denied.",
      );
      check(
        shared.includes(action) ||
          (role === "merchant" && store.includes(action)) ||
          (role === "coordinator" && admin.includes(action)),
        "Access denied.",
      );
      if (me.approved === false && !["join", "read"].includes(action))
        check(false, "Waiting for coordinator approval.");
    }
    if (!["join", "create", "chat", "read", "extract"].includes(action)) {
      check(
        (body.roundId ?? (database ? undefined : 1)) === room.round.id,
        "The active round changed. Refresh and try again.",
      );
    }
    if (action === "order" || action === "extract" || action === "addUnlisted")
      check(room.shop.open, "The shop is paused.");
    if (action === "checkout" || action === "verifyPayment") {
      check(body.roundId === room.round.id, "Select the current round.");
      return payment(code, room, me.flat, action === "checkout");
    }
    if (action === "extract") {
      check(room.round.status === "Open", "The round is closed.");
      const text = clean(body.text, 600);
      check(text, "Enter a grocery message of up to 600 characters.");
      const key = room.rehearsal ? "" : process.env.GROQ_API_KEY?.trim();
      if (key) {
        const recent = (limits.get(token) || []).filter(
          (t) => Date.now() - t < 60000,
        );
        check(
          recent.length < 12,
          "Please wait a minute before matching another list.",
        );
        limits.set(token, [...recent, Date.now()]);
      }
      const availableStock = goods.map((g, i) =>
        Math.max(
          0,
          g.stock -
            (otherReserved[i] || 0) -
            sum(room.members.filter((m) => m !== me).map((m) => m.packs[i] || 0)),
        ),
      );
      return extract(text, key || "", fetch, goods, availableStock);
    }
    if (database && action === "linkStore") {
      const storeCode = clean(body.storeCode,12).toUpperCase();
      const source = await db.load(storeCode);
      check(source && !source.storeCode && storeCode !== code && source.storeOwner && source.members.some(m => m.account === source.storeOwner && m.merchant), "Store code not found. Ask the store owner for their code.");
      check(!room.storeOwner, "This society already has a linked store.");
      check(!room.members.some(m => sum(m.packs)>0) && room.round.status === "Open", "Link the store before residents place orders.");
      check(!room.members.some(m => m.flat === "STORE"), "The STORE identifier is already in use.");
      room.storeOwner=source.storeOwner;
      room.storeCode=storeCode;
      room.sharedInventory=true;
      room.store=source.store;
      room.shop=structuredClone(source.shop);
      room.members.forEach(m=>m.packs=room.shop.products.map(()=>0));
      const owner=source.members.find(m=>m.account===source.storeOwner)!;
      room.members.push({name:owner.name,flat:"STORE",token:randomUUID(),packs:room.shop.products.map(()=>0),account:source.storeOwner,merchant:true,approved:true});
      master=source;
      masterCode=storeCode;
    } else if (database && action === "markPaid") {
      const flat = clean(body.flat, 14).toUpperCase()
      check(room.members.some((member) => member.flat === flat), "Choose a resident.")
      room.round.payments = { ...room.round.payments, [flat]: body.paid === false ? "Expired" : "Paid" }
    } else if (database && action === "removeMember") {
      const flat = clean(body.flat, 14).toUpperCase()
      check(flat && flat !== me.flat, "You cannot remove your own account.")
      check(room.members.some((member) => member.flat === flat), "Choose a resident.")
      room.members = room.members.filter((member) => member.flat !== flat)
    } else if (database && action === "approveMember") {
      const member = room.members.find((candidate) => candidate.flat === clean(body.flat, 14).toUpperCase())
      check(member, "Choose a resident.")
      member.approved = true
    } else if (database && action === "assignMerchant") {
      check(
        body.flat === "" || room.members.some((m) => m.flat === body.flat),
        "Choose a member.",
      );
      check(!room.members.some(m => m.flat === body.flat && m.coordinator), "Coordinator and store owner must be separate accounts.");
      for (const member of room.members)
        member.merchant = member.flat === body.flat;
    } else if (action === "addUnlisted") {
      check(!room.packed && room.round.status === "Open", "The round is closed.");
      check(Array.isArray(body.items) && body.items.length > 0 && body.items.length <= 20, "Add at least one item.");
      room.round.requests ??= [];
      for (const raw of body.items) {
        const rawItemName = clean(raw.itemName, 50);
        if (!rawItemName || isParserFragment(rawItemName)) continue;
        const cleaned = cleanProductPhrase(rawItemName);
        const itemName = cleaned
          ? cleaned.split(/\s+/).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ")
          : "";
        const normalizedName = (cleanProductPhrase(clean(raw.normalizedName, 50)) || cleaned).toLowerCase();
        const originalText = clean(raw.originalText, 120);
        const unit = ["kg", "L", "pc"].includes(raw.unit) ? raw.unit : "pc";
        const quantity = Number(raw.quantity);
        const requestedQuantity = Number(raw.requestedQuantity);
        const requestedUnit = clean(raw.requestedUnit, 16) || unit;
        if (!itemName || isParserFragment(itemName) || !isValidProductName(itemName)) continue;
        if (goods.some((g) => g.active && g.name.toLowerCase() === normalizedName)) continue;
        check(
          normalizedName &&
            originalText &&
            Number.isFinite(quantity) &&
            quantity > 0 &&
            quantity <= 1000 &&
            Number.isFinite(requestedQuantity) &&
            requestedQuantity > 0,
          "Check the requested item and quantity.",
        );
        const existingReq = room.round.requests.find(
          (r) =>
            r.flat === me.flat &&
            r.status === "unlisted" &&
            r.normalizedName === normalizedName &&
            r.unit === unit,
        );
        if (existingReq) {
          existingReq.quantity = Number((existingReq.quantity + quantity).toFixed(3));
          if (existingReq.requestedUnit === requestedUnit) {
            existingReq.requestedQuantity = Number(
              (existingReq.requestedQuantity + requestedQuantity).toFixed(3),
            );
          } else {
            existingReq.requestedQuantity = existingReq.quantity;
            existingReq.requestedUnit = unit;
          }
          existingReq.originalText = originalText;
        } else {
          room.round.requests.push({
            id: randomUUID(),
            flat: me.flat,
            originalText,
            itemName,
            normalizedName,
            quantity,
            unit,
            requestedQuantity,
            requestedUnit,
            status: "unlisted",
          });
        }
      }
    } else if (action === "acknowledgeRequests") {
      for (const req of room.round.requests ?? []) {
        if (req.flat === me.flat && req.status !== "unlisted") req.seen = true;
      }
    } else if (action === "resolveUnlisted") {
      check(room.round.status === "Open", "Cannot resolve unlisted items after cut-off.");
      const normalizedName = clean(body.normalizedName, 50).toLowerCase();
      const unit = ["kg", "L", "pc"].includes(body.unit) ? body.unit : "";
      const decision = clean(body.decision, 20);
      check(
        normalizedName && unit && ["catalogue", "source", "decline"].includes(decision),
        "Invalid resolution request.",
      );
      const targetRooms = linkedRooms.length
        ? [{ code, room }, ...linkedRooms.filter((e) => e.code !== code)]
        : [{ code, room }];
      const matching = targetRooms.flatMap((entry) =>
        (entry.room.round.requests ?? [])
          .filter(
            (r) =>
              r.status === "unlisted" &&
              r.normalizedName === normalizedName &&
              r.unit === unit,
          )
          .map((r) => ({ entry, req: r })),
      );
      check(matching.length > 0, "No waiting requests found for this item.");
      const now = Date.now();
      const dirtyEntries = new Map<string, Room>();
      if (decision === "catalogue") {
        const productIndex = room.shop.products.length;
        const p = body.product;
        check(p && typeof p === "object", "Enter product details.");
        const pack = Number(p.pack);
        const retail = Number(p.retail);
        const stock = Number(p.stock);
        const { packSize } = productBase({ pack, unit: String(p.unit || "kg") });
        check(Number.isFinite(pack) && pack > 0 && Number.isSafeInteger(retail) && retail >= 1 && Number.isSafeInteger(stock) && stock >= 0, "Check price, pack size, and stock.");
        const totalPacksNeeded = matching.reduce(
          (sumPacks, { req }) => sumPacks + Math.max(1, Math.ceil(req.quantity / packSize)),
          0,
        );
        check(stock >= totalPacksNeeded, "Enter at least " + totalPacksNeeded + " packs in stock for waiting requests.");
        merchant(room, {
          action: "product",
          index: productIndex,
          revision: body.revision ?? room.shop.revision,
          product: p,
        });
        const added = room.shop.products[productIndex];
        const totalBaseQty = Number((totalPacksNeeded * productBase(added).packSize).toFixed(3));
        const effectiveBaseRate = tierProgress(added, totalBaseQty).currentRate;
        const effectivePackRate = toPackRate(effectiveBaseRate, added);
        for (const entry of targetRooms) {
          if (entry.code !== code) {
            entry.room.shop = structuredClone(room.shop);
            entry.room.members.forEach((m) => {
              while (m.packs.length < room.shop.products.length) m.packs.push(0);
            });
            dirtyEntries.set(entry.code, entry.room);
          }
        }
        for (const { entry, req } of matching) {
          const packsToAdd = Math.max(1, Math.ceil(req.quantity / productBase(added).packSize));
          const member = entry.room.members.find((m) => m.flat === req.flat);
          if (member) member.packs[productIndex] = (member.packs[productIndex] || 0) + packsToAdd;
          req.status = "confirmed";
          req.productIndex = productIndex;
          req.unitPrice = effectivePackRate;
          req.decisionNote = "Available at " + formatDualPrice(effectiveBaseRate, added, (v) => "₹" + v.toLocaleString("en-IN"));
          req.decidedAt = now;
          req.seen = false;
          if (entry.code !== code) dirtyEntries.set(entry.code, entry.room);
        }
      } else if (decision === "source") {
        const unitPrice = Number(body.unitPrice);
        check(Number.isSafeInteger(unitPrice) && unitPrice >= 1 && unitPrice <= 100000, "Enter a valid whole-rupee price.");
        for (const { entry, req } of matching) {
          req.status = "confirmed";
          req.unitPrice = unitPrice;
          req.decisionNote = "Available at ₹" + unitPrice + " per " + req.unit;
          req.decidedAt = now;
          req.seen = false;
          if (entry.code !== code) dirtyEntries.set(entry.code, entry.room);
        }
      } else {
        for (const { entry, req } of matching) {
          req.status = "declined";
          req.decisionNote = "Not available";
          req.decidedAt = now;
          req.seen = false;
          if (entry.code !== code) dirtyEntries.set(entry.code, entry.room);
        }
      }
      for (const [entryCode, entryRoom] of dirtyEntries) {
        entryRoom.version++;
        await persist(entryCode, entryRoom);
      }
      linkedRooms = linkedRooms.map((e) =>
        e.code === code ? { code, room } : { code: e.code, room: dirtyEntries.get(e.code) ?? e.room },
      );
    } else if (action === "seedCatalogue") {
      check(body.revision === room.shop.revision, "The store changed. Refresh and retry.");
      const existing = new Set(room.shop.products.map((p) => p.name.toLowerCase()));
      let addedCount = 0;
      for (const item of EXTRA_KIRANA_ITEMS) {
        if (existing.has(item.name.toLowerCase()) || room.shop.products.length >= 250) continue;
        room.shop.products.push({ ...item, steps: [...item.steps] });
        room.members.forEach((m) => m.packs.push(0));
        existing.add(item.name.toLowerCase());
        addedCount++;
      }
      if (addedCount > 0) {
        room.shop.revision++;
        const targetRooms = linkedRooms.length
          ? [{ code, room }, ...linkedRooms.filter((e) => e.code !== code)]
          : [{ code, room }];
        const now = Date.now();
        for (const entry of targetRooms) {
          if (entry.code !== code) {
            entry.room.shop = structuredClone(room.shop);
            entry.room.members.forEach((m) => {
              while (m.packs.length < room.shop.products.length) m.packs.push(0);
            });
          }
          if (entry.room.round.status === "Open") {
            for (const req of entry.room.round.requests ?? []) {
              if (req.status !== "unlisted") continue;
              const matchIdx = room.shop.products.findIndex((p) => {
                const terms = [p.name.toLowerCase(), ...p.words.split("|").map((w) => w.trim().toLowerCase())];
                return p.active && terms.includes(req.normalizedName);
              });
              if (matchIdx < 0) continue;
              const added = room.shop.products[matchIdx];
              const packsToAdd = Math.max(1, Math.ceil(req.quantity / productBase(added).packSize));
              const member = entry.room.members.find((m) => m.flat === req.flat);
              if (member) member.packs[matchIdx] = (member.packs[matchIdx] || 0) + packsToAdd;
              req.status = "confirmed";
              req.productIndex = matchIdx;
              req.unitPrice = added.retail;
              req.decisionNote = "Available at " + formatDualPrice(toBaseRate(added.retail, added), added, (v) => "₹" + v.toLocaleString("en-IN"));
              req.decidedAt = now;
              req.seen = false;
            }
          }
          if (entry.code !== code) {
            entry.room.version++;
            await persist(entry.code, entry.room);
          }
        }
      }
    } else if (["profile", "product", "stock", "checkBag"].includes(action)) {
      const extra = {name:"",flat:"",token:"",packs:otherReserved};
      if(master && ["profile","product","stock"].includes(action))room.members.push(extra);
      try { merchant(room, body); } finally { if(room.members.at(-1)===extra)room.members.pop(); }
      if (action === "product" && room.round.status === "Open") {
        const idx = body.index;
        const added = room.shop.products[idx];
        if (added?.active) {
          const terms = [added.name.toLowerCase(), ...added.words.split("|").map((w) => w.trim().toLowerCase())];
          const now = Date.now();
          for (const req of room.round.requests ?? []) {
            if (req.status === "unlisted" && terms.includes(req.normalizedName)) {
              const packsToAdd = Math.max(1, Math.ceil(req.quantity / productBase(added).packSize));
              const member = room.members.find((m) => m.flat === req.flat);
              if (member) member.packs[idx] = (member.packs[idx] || 0) + packsToAdd;
              req.status = "confirmed";
              req.productIndex = idx;
              req.unitPrice = added.retail;
              req.decisionNote = "Available at " + formatDualPrice(toBaseRate(added.retail, added), added, (v) => "₹" + v.toLocaleString("en-IN"));
              req.decidedAt = now;
              req.seen = false;
            }
          }
        }
      }
    }
    else if (action === "chat") {
      const text = clean(body.text, 600);
      check(text, "Enter a message of up to 600 characters.");
      room.messages.push({
        text,
        name: me.name,
        flat: me.flat,
        time: Date.now(),
      });
    } else if (action === "order") {
      check(!room.packed, "The store has already packed this round.");
      check(room.round.status === "Open", "This round is closed.");
      const packs = body.packs;
      check(
        (!database && body.revision === undefined) ||
          body.revision === room.shop.revision,
        "Catalogue updated. Review your bag and retry.",
      );
      check(
        Array.isArray(packs) &&
          packs.length === goods.length &&
          packs.every((n) => Number.isFinite(n) && n >= 0 && n <= 10000 && Math.round(n * 1000) === Number((n * 1000).toFixed(0))),
        "Invalid bag.",
      );
      check(
        goods.every((g, i) => g.active || !packs[i]),
        "Remove unavailable items first.",
      );
      const other = room.members.filter((m) => m !== me);
      goods.forEach((g, i) =>
        check(
          Math.round((packs[i] + sum(other.map((m) => m.packs[i])) + (otherReserved[i]||0)) * 1000) <= g.stock * 1000,
          "Stock changed. Reduce " + g.name + " and try again.",
        ),
      );
      me.packs = packs.map((n) => Number(n.toFixed(3)));
    } else if (!["join", "create", "read"].includes(action)) {
      manage(room, body);
    }
    if (action !== "read") {
      room.version++;
      await persist(code, room, action === "create");
      if(master && master!==room && ["linkStore","order","product","seedCatalogue","stock","profile","pack","newRound","removeMember","resolveUnlisted"].includes(action)){
        if(["product","seedCatalogue","stock","profile","pack","resolveUnlisted"].includes(action)){
          master.shop=structuredClone(room.shop);
          master.store=room.store;
          master.members.forEach((m) => {
            while (m.packs.length < room.shop.products.length) m.packs.push(0);
          });
        }
        master.version++;
        await persist(masterCode,master);
      }
    }
    const access = database
      ? [accountRole]
      : undefined;
    const members = room.members.map(({ name, flat, packs, merchant, approved }) => ({
      name,
      flat,
      packs,
      merchant,
      approved,
    }));
    if (database && accountRole !== "merchant") {
      room.shop.products = room.shop.products.map(({ costPrice: _c, ...rest }) => rest);
      for (const round of [room.round, ...room.history]) {
        if (round.catalog)
          round.catalog = round.catalog.map(({ costPrice: _c, ...rest }) => rest);
      }
    }
    if (database && accountRole === "resident") {
      const mine = me.flat;
      const totals = goods.map((_, i) =>
        sum(members.filter((m) => m.flat !== mine).map((m) => m.packs[i] || 0)),
      );
      members.splice(
        0,
        members.length,
        ...members.filter((m) => m.flat === mine),
        { name: "Neighbours", flat: "*", packs: totals, merchant: undefined, approved: undefined },
      );
      room.shop.log = [];
      for (const round of [room.round, ...room.history]) {
        round.orders = round.orders?.filter((o) => o.flat === mine);
        round.collected = round.collected.filter((f) => f === mine);
        round.prepared = round.prepared?.filter((f) => f === mine);
        if (round.requests)
          round.requests = round.requests.filter((r) => r.flat === mine);
        if (round.payments)
          round.payments = Object.fromEntries(
            Object.entries(round.payments).filter(([f]) => f === mine),
          );
      }
    }
    const { tickets: privateTickets, billRecipients: privateRecipients, ...visible } = room;
    return {
      ...visible,
      otherReserved,
      sharedVersion:master?.version,
      linkedRequests:
        database && accountRole === "merchant" && linkedRooms.length
          ? linkedRooms.map((entry) => ({
              code: entry.code,
              name: entry.room.name,
              requests: entry.room.round.requests ?? [],
            }))
          : undefined,
      access,
      memberCount: room.members.length,
      orderingCount: room.members.filter((m) => sum(m.packs)).length,
      code,
      token: me.token,
      flat: me.flat,
      members,
    };
  }
  return async function api(
    req: IncomingMessage,
    res: ServerResponse,
    account?: string,
    accountRole?: string,
  ) {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    try {
      check(
        req.method === "POST" &&
          req.headers["content-type"] === "application/json",
        "Expected JSON.",
      );
      let payload = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        payload += part;
        check(payload.length < 5000, "Request too large.");
      }
      const body=JSON.parse(payload);
      const atomic=["linkStore","order","addUnlisted","resolveUnlisted","seedCatalogue","product","stock","profile","pack","newRound","removeMember"].includes(body.action);
      const data = atomic && db.transaction
        ? await db.transaction(()=>handle(body,account,accountRole))
        : await handle(body, account, accountRole);
      if(body.action==='order' && rawDb && account){
        try{await orderReceipt(rawDb,String(body.code||'').toUpperCase(),account)}catch{
          // The order is already committed. Do not tell the resident it failed.
          console.error('Could not queue order receipt')
        }
      }
      res.end(JSON.stringify(data));
    } catch (e) {
      res.statusCode =
        e instanceof Error && e.message.startsWith("Another order")
          ? 409
          : e instanceof Error &&
              ["Access denied.", "Join this society first."].includes(e.message)
            ? 403
            : 400;
      res.end(
        JSON.stringify({
          error:
            e instanceof Error && !("code" in e) && e.constructor === Error
              ? e.message
              : "Request failed.",
        }),
      );
    }
  };
}
import {orderReceipt} from './bill-delivery'
