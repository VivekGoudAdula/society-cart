import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { productBase, type Product } from "../frontend/src/catalog";
import { compile } from "../frontend/src/buying";
import { istDateKey } from "../frontend/src/daybookModel";
import type { DaybookEntry } from "../frontend/src/daybookModel";
import type { Customer } from "../frontend/src/ledger";
import { syncAutoDaybookEntries } from "./daybook";
import { ensureStoreSlug, type PublicOrder } from "./public-store";
import type { Room } from "./room-api";

export const DEMO_PASSWORD = "SocietyDemo2026!";
export const DEMO_STORE_CODE = "DEMOSTORE";
export const DEMO_SOCIETY_CODE = "DEMO24";

export const DEMO_ACCOUNTS = [
  {
    email: "merchant@demo.societycart.in",
    name: "Ramesh Gupta",
    role: "merchant" as const,
    flat: "STORE",
    address: "Shop 4, Main Market, Sector 12",
    store: "Ramesh Kirana (Demo)",
  },
  {
    email: "coordinator@demo.societycart.in",
    name: "Vikram Iyer",
    role: "coordinator" as const,
    flat: "COORD",
    address: "B-101, Greenview Residency",
    society: "Greenview Residency (Demo)",
  },
  {
    email: "resident@demo.societycart.in",
    name: "Priya Nair",
    role: "resident" as const,
    flat: "A-101",
    address: "A-101, Greenview Residency",
  },
  {
    email: "resident2@demo.societycart.in",
    name: "Rani Kapoor",
    role: "resident" as const,
    flat: "A-102",
    address: "A-102, Greenview Residency",
  },
];

function demoProduct(
  spec: Omit<Product, "baseUnit" | "packSize" | "active">,
): Product {
  const { baseUnit, packSize } = productBase(spec);
  return {
    ...spec,
    baseUnit,
    packSize,
    active: true,
  };
}

/** Return canonical demo catalogue products (starter indices 0..5 preserved + Sugar and Urad Dal). */
export function buildDemoProducts(): Product[] {
  return [
    demoProduct({
      name: "Basmati Rice",
      category: "Staples",
      pack: 5,
      unit: "kg",
      retail: 500,
      costPrice: 80,
      stock: 30,
      threshold: 5,
      words: "basmati rice|rice|chawal|चावल|బియ్యం",
      steps: [
        { min: 25, rate: 94 },
        { min: 50, rate: 90 },
      ],
    }),
    demoProduct({
      name: "Whole Wheat Atta",
      category: "Staples",
      pack: 1,
      unit: "kg",
      retail: 60,
      costPrice: 48,
      stock: 45,
      threshold: 8,
      words: "whole wheat atta|wheat flour|atta|aata|flour|आटा|పిండి",
      steps: [
        { min: 25, rate: 56 },
        { min: 50, rate: 54 },
      ],
    }),
    demoProduct({
      name: "Sunflower Oil",
      category: "Cooking oils",
      pack: 1,
      unit: "L",
      retail: 160,
      costPrice: 138,
      stock: 22,
      threshold: 5,
      words: "sunflower oil|oil|tel|तेल|నూనె",
      steps: [
        { min: 15, rate: 150 },
        { min: 30, rate: 144 },
      ],
    }),
    demoProduct({
      name: "Fresh Milk",
      category: "Dairy",
      pack: 1,
      unit: "L",
      retail: 64,
      costPrice: 54,
      stock: 32,
      threshold: 6,
      words: "fresh milk|milk|doodh|दूध|పాలు",
      steps: [
        { min: 25, rate: 60 },
        { min: 50, rate: 58 },
      ],
    }),
    demoProduct({
      name: "Tomatoes",
      category: "Vegetables",
      pack: 1,
      unit: "kg",
      retail: 40,
      costPrice: 30,
      stock: 3,
      threshold: 8,
      words: "tomatoes|tomato|tamatar|टमाटर|టమాటా",
      steps: [
        { min: 20, rate: 38 },
        { min: 40, rate: 36 },
      ],
    }),
    demoProduct({
      name: "Toor Dal",
      category: "Pulses",
      pack: 1,
      unit: "kg",
      retail: 150,
      costPrice: 126,
      stock: 28,
      threshold: 6,
      words: "toor dal|dal|daal|दाल|కందిపప్పు",
      steps: [
        { min: 25, rate: 141 },
        { min: 50, rate: 135 },
      ],
    }),
    demoProduct({
      name: "Sugar",
      category: "Staples",
      pack: 1,
      unit: "kg",
      retail: 48,
      costPrice: 38,
      stock: 4,
      threshold: 10,
      words: "sugar|cheeni|chini|shakar|shakkar|चीनी|शक्कर|చక్కెర",
      steps: [
        { min: 25, rate: 45 },
        { min: 50, rate: 43 },
      ],
    }),
    demoProduct({
      name: "Urad Dal",
      category: "Pulses",
      pack: 1,
      unit: "kg",
      retail: 155,
      costPrice: 128,
      stock: 24,
      threshold: 6,
      words: "urad dal|black gram|pappu|minapappu|उड़द दाल|మినపప్పు",
      steps: [
        { min: 15, rate: 146 },
        { min: 30, rate: 140 },
      ],
    }),
  ];
}

function mergeCatalogueWithDemo(existing: Product[]): {
  products: Product[];
  idx: Record<"rice" | "atta" | "oil" | "milk" | "tomato" | "toor" | "sugar" | "urad", number>;
} {
  const demoList = buildDemoProducts();
  const next = existing.map((p) => ({ ...p, steps: p.steps.map((s) => ({ ...s })) }));
  const findOrAdd = (spec: Product): number => {
    const pos = next.findIndex((p) => p.name.toLowerCase() === spec.name.toLowerCase());
    if (pos >= 0) {
      next[pos] = { ...next[pos], ...spec, words: next[pos].words || spec.words };
      return pos;
    }
    next.push(spec);
    return next.length - 1;
  };
  const rice = findOrAdd(demoList[0]);
  const atta = findOrAdd(demoList[1]);
  const oil = findOrAdd(demoList[2]);
  const milk = findOrAdd(demoList[3]);
  const tomato = findOrAdd(demoList[4]);
  const toor = findOrAdd(demoList[5]);
  const sugar = findOrAdd(demoList[6]);
  const urad = findOrAdd(demoList[7]);
  return {
    products: next,
    idx: { rice, atta, oil, milk, tomato, toor, sugar, urad },
  };
}

/** Build clearly labelled Khata, Daybook, Public Order, and Round fixtures for any store. */
export function buildDemoFixtures(
  storeId: string,
  storeName: string,
  slug: string,
  products: Product[],
  idx: Record<"rice" | "atta" | "oil" | "milk" | "tomato" | "toor" | "sugar" | "urad", number>,
  now = Date.now(),
) {
  const prefix = storeId.replace(/[^a-zA-Z0-9]/g, "").slice(-8) || "demo";
  const today = istDateKey(now);
  const dayMs = 86400000;
  const zeroPacks = () => products.map(() => 0);
  const packVec = (pairs: [number, number][]) => {
    const v = zeroPacks();
    for (const [i, count] of pairs) v[i] = count;
    return v;
  };

  // Round #1 (Completed 10 days ago)
  const r1Orders = [
    { flat: "A-101", packs: packVec([[idx.rice, 2], [idx.atta, 10], [idx.sugar, 3], [idx.urad, 2]]) },
    { flat: "B-201", packs: packVec([[idx.rice, 2], [idx.atta, 10], [idx.sugar, 3], [idx.urad, 2]]) },
    { flat: "B-202", packs: packVec([[idx.rice, 1], [idx.atta, 6], [idx.oil, 2]]) },
  ];
  const r1Compiled = compile(r1Orders, undefined, products);

  // Round #2 (Completed 3 hours ago -> gives live week revenue & margin on Insights + Today)
  const r2Orders = [
    { flat: "A-101", packs: packVec([[idx.rice, 2], [idx.atta, 8], [idx.toor, 2], [idx.sugar, 4]]) },
    { flat: "B-201", packs: packVec([[idx.rice, 2], [idx.atta, 10], [idx.oil, 2], [idx.urad, 2]]) },
    { flat: "B-202", packs: packVec([[idx.rice, 1], [idx.atta, 8], [idx.milk, 3], [idx.urad, 1]]) },
    { flat: "C-301", packs: packVec([[idx.atta, 4], [idx.sugar, 3]]) },
  ];
  const r2Compiled = compile(r2Orders, undefined, products);

  const history: Room["history"] = [
    {
      id: 2,
      title: "Weekend Staples (Demo)",
      deadline: now - 4 * 3600000,
      closedAt: now - 3 * 3600000,
      pickup: "Main Gate Gazebo",
      status: "Completed",
      collected: ["A-101", "B-201", "B-202", "C-301"],
      payments: { "A-101": "Paid", "B-201": "Paid", "B-202": "Paid", "C-301": "Paid" },
      catalog: products.map((p) => ({ ...p })),
      rates: r2Compiled.rates,
      orders: r2Orders,
      store: storeName,
      isDemo: true,
    },
    {
      id: 1,
      title: "Monthly Pantry (Demo)",
      deadline: now - 10 * dayMs,
      closedAt: now - 10 * dayMs + 3600000,
      pickup: "Main Gate Gazebo",
      status: "Completed",
      collected: ["A-101", "B-201", "B-202"],
      payments: { "A-101": "Paid", "B-201": "Paid", "B-202": "Paid" },
      catalog: products.map((p) => ({ ...p })),
      rates: r1Compiled.rates,
      orders: r1Orders,
      store: storeName,
      isDemo: true,
    },
  ];

  // Open Round #3: 20 kg Basmati Rice (4 packs -> 5 kg short of 25 kg tier!), 23 kg Atta, 9 kg Sugar, 5 kg Urad Dal + 2 unlisted requests
  const openOrders: Record<string, number[]> = {
    "B-201": packVec([[idx.rice, 2], [idx.atta, 8], [idx.sugar, 4], [idx.urad, 2], [idx.tomato, 3]]),
    "B-202": packVec([[idx.rice, 1], [idx.atta, 10], [idx.sugar, 3], [idx.urad, 2], [idx.tomato, 2]]),
    "C-301": packVec([[idx.rice, 1], [idx.atta, 5], [idx.sugar, 2], [idx.urad, 1]]),
  };

  const openRound: Room["round"] = {
    id: 3,
    title: "Weekly Society Round (Demo)",
    deadline: now + 6 * 3600000,
    pickup: "Main Gate Gazebo",
    status: "Open",
    collected: [],
    isDemo: true,
    requests: [
      {
        id: `demo-req-honey-${prefix}`,
        flat: "B-201",
        originalText: "1 litre forest honey",
        itemName: "Forest Honey",
        normalizedName: "forest honey",
        quantity: 1,
        unit: "L",
        requestedQuantity: 1,
        requestedUnit: "L",
        status: "unlisted",
        isDemo: true,
      },
      {
        id: `demo-req-almonds-${prefix}`,
        flat: "C-301",
        originalText: "2 kg kashmiri almonds",
        itemName: "Kashmiri Almonds",
        normalizedName: "kashmiri almonds",
        quantity: 2,
        unit: "kg",
        requestedQuantity: 2,
        requestedUnit: "kg",
        status: "unlisted",
        isDemo: true,
      },
    ],
  };

  // 8 labelled Khata customers
  const khataCustomers: (Customer & { store_id: string; created_at: number })[] = [
    {
      _id: `demo-${prefix}-cust-1`,
      store_id: storeId,
      name: "Suresh Sharma",
      phone: "9876543210",
      flat: "A-104",
      preferred_language: "hi",
      isDemo: true,
      created_at: now - 30 * dayMs,
      entries: [
        {
          id: `demo-${prefix}-k1a`,
          type: "credit",
          amount: 2150,
          note: "Monthly ration (Demo)",
          source: "manual",
          created_at: now - 28 * dayMs,
          isDemo: true,
        },
        {
          id: `demo-${prefix}-k1b`,
          type: "payment",
          amount: 300,
          note: "Part cash (Demo)",
          source: "manual",
          created_at: now - 14 * dayMs,
          isDemo: true,
        },
      ],
    },
    {
      _id: `demo-${prefix}-cust-2`,
      store_id: storeId,
      name: "Lakshmi Devi",
      phone: "9849012345",
      flat: "B-205",
      preferred_language: "te",
      isDemo: true,
      created_at: now - 25 * dayMs,
      entries: [
        {
          id: `demo-${prefix}-k2a`,
          type: "credit",
          amount: 1920,
          note: "Festival groceries (Demo)",
          source: "manual",
          created_at: now - 22 * dayMs,
          isDemo: true,
        },
        {
          id: `demo-${prefix}-k2b`,
          type: "payment",
          amount: 500,
          note: "UPI transfer (Demo)",
          source: "manual",
          created_at: now - 7 * dayMs,
          isDemo: true,
        },
      ],
    },
    {
      _id: `demo-${prefix}-cust-3`,
      store_id: storeId,
      name: "Rajesh Nair",
      phone: "9811122233",
      flat: "C-302",
      preferred_language: "en",
      isDemo: true,
      created_at: now - 20 * dayMs,
      entries: [
        {
          id: `demo-${prefix}-k3a`,
          type: "credit",
          amount: 960,
          note: "Rice & dal pack (Demo)",
          source: "manual",
          created_at: now - 17 * dayMs,
          isDemo: true,
        },
      ],
    },
    {
      _id: `demo-${prefix}-cust-4`,
      store_id: storeId,
      name: "Anita Verma",
      phone: "9822233344",
      flat: "A-203",
      preferred_language: "hi",
      isDemo: true,
      created_at: now - 18 * dayMs,
      entries: [
        {
          id: `demo-${prefix}-k4a`,
          type: "credit",
          amount: 740,
          note: "Oil & atta (Demo)",
          source: "manual",
          created_at: now - 15 * dayMs,
          isDemo: true,
        },
      ],
    },
    {
      _id: `demo-${prefix}-cust-5`,
      store_id: storeId,
      name: "Venkatesh Rao",
      phone: "",
      flat: "B-102",
      preferred_language: "te",
      isDemo: true,
      created_at: now - 12 * dayMs,
      entries: [
        {
          id: `demo-${prefix}-k5a`,
          type: "credit",
          amount: 520,
          note: "Dairy & vegetables (Demo)",
          source: "manual",
          created_at: now - 9 * dayMs,
          isDemo: true,
        },
      ],
    },
    {
      _id: `demo-${prefix}-cust-6`,
      store_id: storeId,
      name: "Deepak Joshi",
      phone: "9833344455",
      flat: "D-401",
      preferred_language: "en",
      isDemo: true,
      created_at: now - 8 * dayMs,
      entries: [
        {
          id: `demo-${prefix}-k6a`,
          type: "credit",
          amount: 380,
          note: "Household spices (Demo)",
          source: "manual",
          created_at: now - 4 * dayMs,
          isDemo: true,
        },
      ],
    },
    {
      _id: `demo-${prefix}-cust-7`,
      store_id: storeId,
      name: "Kavita Singh",
      phone: "9844455566",
      flat: "B-304",
      preferred_language: "hi",
      isDemo: true,
      created_at: now - 6 * dayMs,
      entries: [
        {
          id: `demo-${prefix}-k7a`,
          type: "credit",
          amount: 210,
          note: "Quick pantry top-up (Demo)",
          source: "manual",
          created_at: now - 2 * dayMs,
          isDemo: true,
        },
      ],
    },
    {
      _id: `demo-${prefix}-cust-8`,
      store_id: storeId,
      name: "Mohan Reddy",
      phone: "9855566677",
      flat: "C-101",
      preferred_language: "te",
      isDemo: true,
      created_at: now - 15 * dayMs,
      entries: [
        {
          id: `demo-${prefix}-k8a`,
          type: "credit",
          amount: 1100,
          note: "Previous bill (Demo)",
          source: "manual",
          created_at: now - 12 * dayMs,
          isDemo: true,
        },
        {
          id: `demo-${prefix}-k8b`,
          type: "payment",
          amount: 1100,
          note: "Settled in full today (Demo)",
          source: "manual",
          created_at: now - 1800000,
          isDemo: true,
        },
      ],
    },
  ];

  // Multi-day Daybook history (today + 4 previous days)
  const daybookEntries: (DaybookEntry & { store_id: string })[] = [
    {
      id: `demo-${prefix}-d0-cash`,
      store_id: storeId,
      type: "sale_cash",
      amount: 4200,
      category: "Counter sales",
      note: "Morning counter sales (Demo)",
      source: "manual",
      date: today,
      created_at: now - 7200000,
      isDemo: true,
    },
    {
      id: `demo-${prefix}-d0-upi`,
      store_id: storeId,
      type: "sale_upi",
      amount: 1850,
      category: "UPI sales",
      note: "QR counter receipts (Demo)",
      source: "voice",
      date: today,
      created_at: now - 5400000,
      isDemo: true,
    },
    {
      id: `demo-${prefix}-d0-exp`,
      store_id: storeId,
      type: "expense",
      amount: 350,
      category: "Operations",
      note: "Tea & local delivery cart (Demo)",
      source: "voice",
      date: today,
      created_at: now - 3600000,
      isDemo: true,
    },
    {
      id: `demo-${prefix}-d1-cash`,
      store_id: storeId,
      type: "sale_cash",
      amount: 5400,
      category: "Sales",
      note: "Walk-in cash sales (Demo)",
      source: "manual",
      date: istDateKey(now - dayMs),
      created_at: now - dayMs,
      isDemo: true,
    },
    {
      id: `demo-${prefix}-d1-upi`,
      store_id: storeId,
      type: "sale_upi",
      amount: 2100,
      category: "Sales",
      note: "PhonePe counter UPI (Demo)",
      source: "manual",
      date: istDateKey(now - dayMs),
      created_at: now - dayMs + 1000,
      isDemo: true,
    },
    {
      id: `demo-${prefix}-d2-pur`,
      store_id: storeId,
      type: "purchase",
      amount: 9500,
      category: "Wholesale mandi",
      note: "Dal & oil replenishment (Demo)",
      source: "manual",
      date: istDateKey(now - 2 * dayMs),
      created_at: now - 2 * dayMs,
      isDemo: true,
    },
    {
      id: `demo-${prefix}-d2-cash`,
      store_id: storeId,
      type: "sale_cash",
      amount: 4100,
      category: "Sales",
      note: "Counter sales (Demo)",
      source: "manual",
      date: istDateKey(now - 2 * dayMs),
      created_at: now - 2 * dayMs + 1000,
      isDemo: true,
    },
    {
      id: `demo-${prefix}-d3-exp`,
      store_id: storeId,
      type: "expense",
      amount: 1200,
      category: "Utilities",
      note: "Shop electricity bill (Demo)",
      source: "voice",
      date: istDateKey(now - 3 * dayMs),
      created_at: now - 3 * dayMs,
      isDemo: true,
    },
    {
      id: `demo-${prefix}-d3-cash`,
      store_id: storeId,
      type: "sale_cash",
      amount: 6100,
      category: "Sales",
      note: "Evening rush sales (Demo)",
      source: "manual",
      date: istDateKey(now - 3 * dayMs),
      created_at: now - 3 * dayMs + 1000,
      isDemo: true,
    },
    {
      id: `demo-${prefix}-d4-upi`,
      store_id: storeId,
      type: "sale_upi",
      amount: 4950,
      category: "Sales",
      note: "QR & cash sales (Demo)",
      source: "manual",
      date: istDateKey(now - 4 * dayMs),
      created_at: now - 4 * dayMs,
      isDemo: true,
    },
  ];

  // Public store orders (clearly labelled Demo)
  const publicOrders: PublicOrder[] = [
    {
      _id: `demo-${prefix}-pub-1`,
      store_id: storeId,
      slug: slug || "ramesh-kirana-demo",
      store: storeName,
      name: "Neha Kapoor (Demo)",
      phone: "9866677788",
      flat: "Flat C-204, Greenview",
      rawText: "1 bag basmati rice, 2 kg atta",
      items: [
        {
          kind: "matched",
          product: idx.rice,
          name: products[idx.rice].name,
          pack: products[idx.rice].pack,
          unit: products[idx.rice].unit,
          quantity: 1,
          unitPrice: products[idx.rice].retail,
          lineTotal: products[idx.rice].retail,
        },
        {
          kind: "matched",
          product: idx.atta,
          name: products[idx.atta].name,
          pack: products[idx.atta].pack,
          unit: products[idx.atta].unit,
          quantity: 2,
          unitPrice: products[idx.atta].retail,
          lineTotal: products[idx.atta].retail * 2,
        },
      ],
      estimatedTotal: products[idx.rice].retail + products[idx.atta].retail * 2,
      status: "New",
      isDemo: true,
      created_at: now - 2400000,
      updated_at: now - 2400000,
    },
    {
      _id: `demo-${prefix}-pub-2`,
      store_id: storeId,
      slug: slug || "ramesh-kirana-demo",
      store: storeName,
      name: "Arvind Mehta (Demo)",
      phone: "9877788899",
      flat: "B-12, Palm Street",
      rawText: "1 L sunflower oil, 1 kg toor dal",
      items: [
        {
          kind: "matched",
          product: idx.oil,
          name: products[idx.oil].name,
          pack: products[idx.oil].pack,
          unit: products[idx.oil].unit,
          quantity: 1,
          unitPrice: products[idx.oil].retail,
          lineTotal: products[idx.oil].retail,
        },
      ],
      estimatedTotal: products[idx.oil].retail,
      status: "Confirmed",
      isDemo: true,
      created_at: now - 5400000,
      updated_at: now - 4800000,
    },
  ];

  return { history, openRound, openOrders, khataCustomers, daybookEntries, publicOrders };
}

/** Populate idempotent, clearly labelled demo data for a store (usable from Settings UI or CLI). */
export async function loadDemoDataForStore(
  db: Db,
  storeId: string,
  now = Date.now(),
) {
  const societies = db.collection<{ _id: string; room: Room }>("societies");
  const allSpaces = await societies.find({ "room.storeOwner": storeId }).toArray();
  const master = allSpaces.find((s) => !s.room.storeCode) ?? allSpaces[0];
  if (!master) throw Error("Store room not found.");

  const settingsCol = db.collection<{
    _id: string;
    upi?: string;
    slug?: string;
    demoRestoreShop?: Room["shop"];
  }>("merchantSettings");
  const existingSettings = await settingsCol.findOne({ _id: storeId });

  if (!existingSettings?.demoRestoreShop) {
    await settingsCol.updateOne(
      { _id: storeId },
      {
        $set: {
          demoRestoreShop: structuredClone(master.room.shop),
          ...(existingSettings?.upi ? {} : { upi: "ramesh.kirana@okicici" }),
        },
      },
      { upsert: true },
    );
  }

  const { products, idx } = mergeCatalogueWithDemo(master.room.shop.products);
  master.room.shop.products = products;
  master.room.shop.revision++;
  master.room.version++;
  await societies.replaceOne({ _id: master._id }, { room: master.room });

  const slug =
    existingSettings?.slug ||
    (await ensureStoreSlug(db, storeId, master.room.store));

  const fixtures = buildDemoFixtures(
    storeId,
    master.room.store,
    slug,
    products,
    idx,
    now,
  );

  // Upsert linked demo society (preserving real linked societies separately).
  const existingDemoSociety =
    allSpaces.find((s) => s._id === DEMO_SOCIETY_CODE) ??
    allSpaces.find((s) => s.room.isDemo && s.room.storeCode);
  const demoCode = existingDemoSociety?._id || `DEMO-${master._id.slice(0, 6)}`;
  const storeOwnerMember = master.room.members.find((m) => m.account === storeId);

  const demoMembers = existingDemoSociety
    ? [...existingDemoSociety.room.members]
    : [
        {
          name: storeOwnerMember?.name || "Store Owner",
          flat: "STORE",
          token: randomUUID(),
          account: storeId,
          merchant: true,
          approved: true,
          packs: products.map(() => 0),
        },
      ];

  const ensureDemoMember = (flat: string, name: string) => {
    let m = demoMembers.find((cand) => cand.flat === flat);
    if (!m) {
      m = {
        name,
        flat,
        token: randomUUID(),
        packs: products.map(() => 0),
        approved: true,
      };
      demoMembers.push(m);
    }
    m.approved = true;
    m.packs = [...(fixtures.openOrders[flat] || products.map(() => 0))];
  };
  for (const m of demoMembers) {
    m.packs = [...(fixtures.openOrders[m.flat] || products.map(() => 0))];
  }
  ensureDemoMember("B-201", "Arjun Mehta");
  ensureDemoMember("B-202", "Meera Iyer");
  ensureDemoMember("C-301", "Karthik Rao");

  const demoRoom: Room = {
    name: existingDemoSociety?.room.name || "Greenview Residency (Demo)",
    store: master.room.store,
    storeOwner: storeId,
    storeCode: master._id,
    sharedInventory: true,
    isDemo: true,
    packed: false,
    version: (existingDemoSociety?.room.version ?? 0) + 1,
    shop: structuredClone(master.room.shop),
    round: fixtures.openRound,
    history: fixtures.history,
    members: demoMembers,
    messages: [
      {
        flat: "COORD",
        name: "Vikram",
        text: "Round #3 (Demo) is open! 5 kg more Basmati Rice drops everyone from ₹500 to ₹470/pack.",
        time: now - 3600000,
      },
      {
        flat: "B-201",
        name: "Arjun",
        text: "Added 2 bags rice and 4 kg sugar.",
        time: now - 2400000,
      },
    ],
  };

  if (existingDemoSociety) {
    await societies.replaceOne({ _id: demoCode }, { room: demoRoom });
  } else {
    await societies.insertOne({ _id: demoCode, room: demoRoom });
  }

  // Clear old demo docs first so re-running stays clean and idempotent.
  const khataCol = db.collection<Customer & { store_id: string }>("khataCustomers");
  const daybookCol = db.collection<DaybookEntry & { store_id: string }>("daybookEntries");
  const publicCol = db.collection<PublicOrder>("publicOrders");

  await Promise.all([
    khataCol.deleteMany({ store_id: storeId, isDemo: true }),
    daybookCol.deleteMany({ store_id: storeId, isDemo: true }),
    publicCol.deleteMany({ store_id: storeId, isDemo: true }),
  ]);

  await Promise.all([
    khataCol.insertMany(fixtures.khataCustomers),
    daybookCol.insertMany(fixtures.daybookEntries),
    publicCol.insertMany(fixtures.publicOrders),
  ]);

  await syncAutoDaybookEntries(db, storeId);

  return {
    demoCode,
    khataCount: fixtures.khataCustomers.length,
    daybookCount: fixtures.daybookEntries.length,
    publicOrderCount: fixtures.publicOrders.length,
  };
}

/** Remove all clearly labelled demo records (isDemo: true) without touching real data. */
export async function clearDemoDataForStore(db: Db, storeId: string) {
  await Promise.all([
    db.collection("khataCustomers").deleteMany({ store_id: storeId, isDemo: true }),
    db.collection("daybookEntries").deleteMany({ store_id: storeId, isDemo: true }),
    db.collection("publicOrders").deleteMany({ store_id: storeId, isDemo: true }),
    db.collection("supplierOrders").deleteMany({ store_id: storeId, isDemo: true }),
  ]);

  const societies = db.collection<{ _id: string; room: Room }>("societies");
  const settingsCol = db.collection<{
    _id: string;
    demoRestoreShop?: Room["shop"];
  }>("merchantSettings");
  const settings = await settingsCol.findOne({ _id: storeId });

  if (settings?.demoRestoreShop) {
    const master = await societies.findOne({
      "room.storeOwner": storeId,
      "room.storeCode": { $exists: false },
    });
    if (master) {
      master.room.shop = settings.demoRestoreShop;
      master.room.shop.revision++;
      master.room.version++;
      await societies.replaceOne({ _id: master._id }, { room: master.room });
    }
    await settingsCol.updateOne({ _id: storeId }, { $unset: { demoRestoreShop: "" } });
  }

  const demoSocieties = await societies
    .find({
      "room.storeOwner": storeId,
      "room.isDemo": true,
      "room.storeCode": { $exists: true },
    })
    .toArray();

  for (const doc of demoSocieties) {
    if (doc._id === DEMO_SOCIETY_CODE) {
      // Keep the shared demo society container intact so demo credentials remain usable cleanly.
      doc.room.history = [];
      doc.room.packed = false;
      doc.room.messages = [];
      doc.room.round = {
        id: 1,
        title: "Weekly essentials",
        deadline: Date.now() + 86400000,
        pickup: "Main gate",
        status: "Open",
        collected: [],
      };
      doc.room.members.forEach((m) => {
        m.packs = doc.room.shop.products.map(() => 0);
      });
      doc.room.version++;
      await societies.replaceOne({ _id: doc._id }, { room: doc.room });
    } else {
      await societies.deleteOne({ _id: doc._id });
    }
  }

  return { cleared: true };
}
