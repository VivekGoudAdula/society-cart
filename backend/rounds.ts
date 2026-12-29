import { moveStock } from "./store";
import { isParserFragment } from "./grocery";
import type { Shop } from "../frontend/src/catalog";
import { compile, type BuyingRound, type Order } from "../frontend/src/buying";
import { empty } from "../frontend/src/round";
type State = {
  shop: Shop;
  store: string;
  round: BuyingRound;
  history: BuyingRound[];
  members: (Order & {name?:string;account?:string})[];
  billRecipients?: Record<number, {flat:string;name:string;account?:string}[]>;
  messages?: { flat: string; name: string; text: string; time: number }[];
  packed: boolean;
  next?: { title: string; pickup: string; deadline: number };
};
export function first(): BuyingRound {
  return {
    id: 1,
    title: "Weekly essentials",
    deadline: Date.now() + 86400000,
    pickup: "Main gate",
    status: "Open",
    collected: [],
  };
}
function ensure(ok: unknown, msg: string) {
  if (!ok) throw Error(msg);
}
function close(s: State) {
  const r = s.round;
  r.status = "Closed";
  r.closedAt = Date.now();
  r.catalog = s.shop?.products.map((g) => ({ ...g }));
  r.store = s.store;
  const { flats, rates } = compile(s.members, undefined, r.catalog);
  r.orders = flats.map(({ flat, packs }) => ({ flat, packs: [...packs] }));
  // Keep a former resident's receipt separate from the next occupant of a flat.
  const ordered = new Set([...flats.map(f=>f.flat), ...(r.requests||[]).filter(q=>q.status==='confirmed').map(q=>q.flat)]);
  s.billRecipients ??= {};
  s.billRecipients[r.id] = s.members.filter(m=>ordered.has(m.flat))
    .map(m=>({flat:m.flat,name:m.name||'',account:m.account}));
  r.rates = rates;
  if (r.requests?.length) {
    const now = Date.now();
    // Drop parser-rejected fragments so only real store requests expire at cut-off.
    r.requests = r.requests.filter((req) => !isParserFragment(req.itemName));
    for (const req of r.requests) {
      if (req.status === "unlisted") {
        req.status = "declined";
        req.decisionNote = "Store did not confirm in time";
        req.decidedAt = now;
        req.seen = false;
      }
    }
  }
}
export function refresh(s: State) {
  if (!s.round) {
    s.round = first();
    s.history = [];
    if (s.packed) {
      close(s);
      s.round.status = "Packed";
    }
    return true;
  }
  if (s.round.status === "Open" && Date.now() >= s.round.deadline) {
    close(s);
    return true;
  }
  return false;
}
export function manage(s: State, b: any) {
  const r = s.round;
  const open = r.status === "Open";
  const config = () => {
    const title = typeof b.title === "string" ? b.title.trim() : "",
      pickup = typeof b.pickup === "string" ? b.pickup.trim() : "";
    ensure(
      title && title.length <= 64 && pickup && pickup.length <= 80,
      "Enter a round name and collection point.",
    );
    ensure(
      Number.isSafeInteger(b.deadline) &&
        b.deadline > Date.now() &&
        b.deadline < 8640000000000000,
      "Choose a future cutoff.",
    );
    return { title, pickup, deadline: b.deadline };
  };
  switch (b.action) {
    case "plan":
      s.next = config();
      break;
    case "discardPlan":
      delete s.next;
      break;
    case "newRound":
      ensure(
        r.status === "Completed" ||
          !compile(s.members, undefined, s.shop.products).flats.length,
        "Finish collections before starting a new round.",
      );
      if (open) close(s);
      r.messages = [...(s.messages || [])];
      s.history.unshift(r);
      s.round = { ...first(), ...config(), id: r.id + 1 };
      s.members.forEach((m) => (m.packs = s.shop.products.map(() => 0)));
      s.messages = [];
      s.packed = false;
      delete s.next;
      break;
    case "editRound":
      ensure(open, "Only an open round can be edited.");
      Object.assign(r, config());
      break;
    case "closeRound":
      ensure(open, "This round has already closed.");
      close(s);
      break;
    case "reopen":
      ensure(!Object.values(r.payments??{}).some(s=>s!=='Expired'),'Cannot reopen after a resident has started or completed payment.')
      ensure(
        r.status === "Closed" && !r.collected.length,
        "Only an unpacked round can reopen.",
      );
      ensure(
        s.members.every((m) =>
          m.packs.every((n, i) => !n || s.shop.products[i]?.active),
        ),
        "Restore hidden products first.",
      );
      delete r.rates;
      delete r.catalog;
      delete r.orders;
      delete r.closedAt;
      delete r.prepared;
      Object.assign(r, config(), { status: "Open", collected: [] });
      break;
    case "pack":
      ensure(
        typeof b.packed === "boolean" &&
          compile(s.members, undefined, s.shop.products).flats.length,
        "No orders yet.",
      );
      if (b.packed) {
        ensure(open || r.status === "Closed", "Already packed.");
        if (open) close(s);
        moveStock(s, -1);
        r.status = "Packed";
      } else {
        ensure(
          r.status === "Packed" && !r.collected.length,
          "Cannot unpack after collection.",
        );
        moveStock(s, 1);
        r.status = "Closed";
      }
      s.packed = b.packed;
      break;
    case "collect":
      ensure(
        r.status === "Packed" && r.orders?.some((o) => o.flat === b.flat),
        "Select a packed order.",
      );
      ensure(typeof b.done === "boolean", "Missing collection status.");
      r.collected = r.collected.filter((f) => f !== b.flat);
      if (b.done) r.collected.push(b.flat);
      break;
    case "finish":
      ensure(
        r.status === "Packed" && r.collected.length === r.orders?.length,
        "Confirm all collections first.",
      );
      r.status = "Completed";
      break;
    default:
      throw Error("Unknown action.");
  }
}
