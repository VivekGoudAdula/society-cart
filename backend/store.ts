import {
  fullKiranaShop,
  initialShop,
  productBase,
  toBaseRate,
  type Shop,
  type Product,
} from "../frontend/src/catalog";
import type { BuyingRound, Order } from "../frontend/src/buying";
import { sum } from "../frontend/src/round";
import { isParserFragment } from "./grocery";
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
const twoDecimals = (v: number, min = 0.01) =>
  Number.isFinite(v) &&
  v >= min &&
  v <= 1000000 &&
  Math.round(v * 100) === Number((v * 100).toFixed(0));
const threeDecimals = (v: number, min = 0.001) =>
  Number.isFinite(v) &&
  v >= min &&
  v <= 1000000 &&
  Math.round(v * 1000) === Number((v * 1000).toFixed(0));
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
/** Migrate legacy pack-based catalogue tiers to realistic base-quantity tiers. */
function migrateProduct(p: Product, seededByName: Map<string, Product>): boolean {
  if (p.baseUnit && p.packSize) return false;
  const { baseUnit, packSize } = productBase(p);
  p.baseUnit = baseUnit;
  p.packSize = packSize;
  const seeded = seededByName.get(p.name.toLowerCase());
  const oldSeedPattern =
    p.steps.length > 0 && p.steps.every((s) => s.min === 10 || s.min === 20 || s.min === 30);
  if (seeded && p.retail === seeded.retail && p.pack === seeded.pack && (!p.steps.length || oldSeedPattern)) {
    p.steps = seeded.steps.map((s) => ({ ...s }));
    return true;
  }
  const retailBase = toBaseRate(p.retail, p);
  let last = 0;
  let prevRate = retailBase;
  const converted: { min: number; rate: number }[] = [];
  for (const s of p.steps) {
    const min = Number((s.min * packSize).toFixed(3));
    const rate = Number((s.rate / packSize).toFixed(2));
    if (min > last && rate > 0 && rate <= prevRate) {
      converted.push({ min, rate });
      last = min;
      prevRate = rate;
    }
  }
  p.steps = converted;
  if (p.costPrice !== undefined && packSize !== 1) {
    p.costPrice = Number((p.costPrice / packSize).toFixed(2));
  }
  return true;
}
export function migrate(s: State) {
  if (!s.shop) {
    s.shop = initialShop();
    for (const round of [...(s.history || []), s.round])
      if (round && round.status !== "Open")
        round.catalog = initialShop().products;
    if (s.packed) moveStock(s, -1);
    return true;
  }
  const seededByName = new Map(
    fullKiranaShop().products.map((p) => [p.name.toLowerCase(), p]),
  );
  let changed = false;
  for (const p of s.shop.products) {
    if (migrateProduct(p, seededByName)) changed = true;
  }
  for (const round of [s.round, ...(s.history || [])]) {
    if (round?.requests?.length) {
      const cleaned = round.requests.filter((req) => !isParserFragment(req.itemName));
      if (cleaned.length !== round.requests.length) {
        round.requests = cleaned;
        changed = true;
      }
    }
  }
  return changed;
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
    const threshold =
      p.threshold === undefined || p.threshold === null || p.threshold === ""
        ? 5
        : Number(p.threshold);
    ensure(
      integer(p.retail, 1) &&
        integer(threshold) &&
        Number.isFinite(p.pack) &&
        p.pack > 0 &&
        p.pack <= 10000 &&
        Number.isInteger(p.pack * 1000) &&
        ["kg", "L", "g", "ml", "pc"].includes(p.unit),
      "Check pack size, price and stock alert.",
    );
    const hasCost = p.costPrice !== undefined && p.costPrice !== null && p.costPrice !== "";
    if (hasCost) {
      ensure(twoDecimals(Number(p.costPrice), 0), "Enter a valid cost price.");
    }
    ensure(
      Array.isArray(p.steps) && p.steps.length <= 6,
      "Up to six bulk discounts per product.",
    );
    const { baseUnit, packSize } = productBase({ pack: p.pack, unit: p.unit });
    const retailBase = toBaseRate(p.retail, { pack: p.pack, unit: p.unit, baseUnit, packSize });
    let last = 0,
      rate = retailBase;
    const steps = p.steps.map((t: any) => {
      const min = Number(t.min);
      const tRate = Number(t.rate);
      ensure(
        threeDecimals(min, 0.001) &&
          twoDecimals(tRate, 0.01) &&
          min > last &&
          tRate <= rate + 1e-6,
        "Increase base quantities and do not raise prices for each tier.",
      );
      last = min;
      rate = tRate;
      return { min, rate: tRate };
    });
    const stock = current?.stock ?? p.stock;
    ensure(integer(stock), "Enter whole packs in stock.");
    const product: Product = {
      name,
      category: label(p.category, 32),
      stock,
      pack: p.pack,
      unit: p.unit,
      baseUnit,
      packSize,
      retail: p.retail,
      ...(hasCost ? { costPrice: Number(p.costPrice) } : {}),
      steps,
      active: p.active === true,
      threshold,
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
      const currBase = productBase(current);
      const reservedBase = reserved * currBase.packSize;
      const before = current.steps.reduce(
        (v, t) => (reservedBase >= t.min ? t.rate : v),
        toBaseRate(current.retail, current),
      );
      const after = steps.reduce(
        (v: number, t: any) => (reservedBase >= t.min ? t.rate : v),
        retailBase,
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
