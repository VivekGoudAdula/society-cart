import { initialShop, type Shop, type Product } from "../frontend/src/catalog";
import type { BuyingRound, Order } from "../frontend/src/buying";
import { sum } from "../frontend/src/round";
type State = {
  shop: Shop;
  store: string;
  round: BuyingRound;
  members: Order[];
  packed: boolean;
  history: BuyingRound[];
};
function ensure(ok: unknown, msg: string): asserts ok {
  if (!ok) throw Error(msg);
}
const integer = (v: number, min = 0) =>
  Number.isSafeInteger(v) && v >= min && v <= 1000000;
function label(value: unknown, length = 50) {
  ensure(
    typeof value === "string" &&
      value.trim() &&
      value.length <= length &&
      !/^[=+@-]|[\r\n]/.test(value.trim()),
    "Check the text fields.",
  );
  return value.trim();
}
export function migrate(s: State) {
  if (s.shop) return false;
  s.shop = initialShop();
  for (const round of [...(s.history || []), s.round])
    if (round && round.status !== "Open")
      round.catalog = initialShop().products;
  if (s.packed) moveStock(s, -1);
  return true;
}
function adjust(shop: Shop, index: number, change: number, reason: string) {
  const item = shop.products[index];
  ensure(
    Number.isSafeInteger(change) && integer(item.stock + change),
    "Invalid stock adjustment.",
  );
  item.stock += change;
  shop.log.unshift({ at: Date.now(), index, change, reason });
  shop.log.length = Math.min(shop.log.length, 200);
}
export function moveStock(s: State, direction: number) {
  s.shop.products.forEach((_, i) => {
    const n = Math.ceil(sum(s.members.map((m) => m.packs[i] || 0)));
    if (n)
      adjust(
        s.shop,
        i,
        n * direction,
        (direction < 0 ? "Packed" : "Unpacked") + " · #" + s.round.id,
      );
  });
  s.shop.revision++;
}
export function merchant(s: State, b: any) {
  const shop = s.shop;
  const items = shop.products;
  const i = b.index;
  const current = items[i];
  const reserved = s.packed ? 0 : sum(s.members.map((m) => m.packs[i] || 0));
  if (b.action === "checkBag") {
    ensure(
      s.round.status === "Closed" &&
        s.round.orders?.some((o) => o.flat === b.flat),
      "Close the round before preparing bags.",
    );
    const list = (s.round.prepared || []).filter((f) => f !== b.flat);
    if (b.ready) list.push(b.flat);
    s.round.prepared = list;
    return;
  }
  ensure(
    b.revision === shop.revision,
    "The store changed. Reopen this editor to refresh.",
  );
  if (b.action === "profile") {
    s.store = label(b.name, 48);
    shop.description = label(b.description, 120);
    shop.hours = label(b.hours);
    shop.open = b.open === true;
  } else if (b.action === "stock") {
    ensure(
      Number.isInteger(i) &&
        current &&
        Number.isSafeInteger(b.change) &&
        b.change !== 0 &&
        current.stock + b.change >= reserved,
      "Keep enough stock for all reserved packs.",
    );
    adjust(shop, i, b.change, label(b.reason));
  } else if (b.action === "product") {
    ensure(
      Number.isInteger(i) && i >= 0 && i <= items.length,
      "Invalid product.",
    );
    const p = b.product;
    const name = label(p.name);
    ensure(
      !items.some(
        (g, j) => j !== i && g.name.toLowerCase() === name.toLowerCase(),
      ),
      "Use a unique product name.",
    );
    ensure(
      integer(p.retail, 1) &&
        integer(p.threshold) &&
        Number.isFinite(p.pack) &&
        p.pack > 0 &&
        p.pack <= 10000 &&
        Number.isInteger(p.pack * 1000) &&
        ["kg", "L", "g", "ml", "pc"].includes(p.unit),
      "Check pack size, price and stock alert.",
    );
    const hasCost = p.costPrice !== undefined && p.costPrice !== null && p.costPrice !== "";
    if (hasCost) {
      ensure(integer(Number(p.costPrice), 0), "Enter a valid whole-rupee cost price.");
    }
    ensure(
      Array.isArray(p.steps) && p.steps.length <= 6,
      "Up to six bulk discounts per product.",
    );
    let last = 1,
      rate = p.retail;
    const steps = p.steps.map((t: any) => {
      ensure(
        integer(t.min, 2) &&
          integer(t.rate, 1) &&
          t.min > last &&
          t.rate <= rate,
        "Increase quantities and do not raise prices for each tier.",
      );
      last = t.min;
      rate = t.rate;
      return { min: last, rate };
    });
    const stock = current?.stock ?? p.stock;
    ensure(integer(stock), "Enter whole packs in stock.");
    const product: Product = {
      name,
      category: label(p.category, 32),
      stock,
      pack: p.pack,
      unit: p.unit,
      retail: p.retail,
      ...(hasCost ? { costPrice: Number(p.costPrice) } : {}),
      steps,
      active: p.active === true,
      threshold: p.threshold,
      words:
        current && current.name === name ? current.words : name.toLowerCase(),
    };
    if (
      current &&
      (reserved ||
        (s.round.status === "Packed" &&
          s.round.orders?.some((o) => o.packs[i])))
    )
      ensure(
        product.active &&
          name === current.name &&
          p.unit === current.unit &&
          p.pack === current.pack,
        "Reserved products must keep their name, pack and visibility.",
      );
    if (current && reserved && s.round.status === "Open") {
      const before = current.steps.reduce(
        (v, t) => (reserved >= t.min ? t.rate : v),
        current.retail,
      );
      const after = steps.reduce(
        (v: number, t: any) => (reserved >= t.min ? t.rate : v),
        p.retail,
      );
      ensure(after <= before, "This price would increase an existing order.");
    }
    if (!current) {
      ensure(items.length < 250, "Catalogue limit reached.");
      s.members.forEach((m) => m.packs.push(0));
    }
    items[i] = product;
  } else throw Error("Unknown store action.");
  shop.revision++;
}
