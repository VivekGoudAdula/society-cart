import test from "node:test";
import assert from "node:assert/strict";
import { buildTodayFromSnapshot } from "../backend/today";
import { initialShop } from "../frontend/src/catalog";
import { istDateKey, type DaybookEntry } from "../frontend/src/daybookModel";
import type { Room } from "../backend/room-api";
import type { Customer } from "../frontend/src/ledger";
import type { PublicOrder } from "../backend/public-store";

test("buildTodayFromSnapshot aggregates all 8 merchant Today cards accurately", () => {
  const now = Date.UTC(2026, 11, 28, 12, 0, 0);
  const today = istDateKey(now);
  const yesterday = istDateKey(now - 86400000);

  const shop = initialShop();
  // Set Rice threshold = 10 while stock = 12 (safe unless demand pushes remaining <= 10)
  // Set Atta stock = 3 with default/custom threshold = 5 -> low stock by threshold
  shop.products[0].threshold = 5;
  shop.products[0].stock = 4; // 4 packs * 5 kg = 20 kg
  shop.products[0].costPrice = 80;
  shop.products[1].stock = 3;
  shop.products[1].threshold = 5;
  shop.products[1].costPrice = 45;

  const openRoom: Room = {
    store: "Ramesh Kirana",
    name: "Greenview",
    version: 1,
    packed: false,
    shop: structuredClone(shop),
    history: [
      {
        id: 0,
        title: "Last week",
        deadline: now - 3 * 86400000,
        closedAt: now - 3600000,
        pickup: "Gate",
        status: "Completed",
        collected: ["A-101"],
        catalog: structuredClone(shop.products),
        rates: shop.products.map((p) => p.retail),
        orders: [{ flat: "A-101", packs: [2, 0, 0, 0, 0, 0] }],
      },
    ],
    round: {
      id: 1,
      title: "Midweek essentials",
      deadline: now + 3 * 3600000,
      pickup: "Gate",
      status: "Open",
      collected: [],
      requests: [
        {
          id: "req1",
          flat: "A-101",
          originalText: "2 kg sugar",
          itemName: "Sugar",
          normalizedName: "sugar",
          quantity: 2,
          unit: "kg",
          requestedQuantity: 2,
          requestedUnit: "kg",
          status: "unlisted",
        },
      ],
    },
    members: [
      {
        name: "Asha",
        flat: "A-101",
        token: "t1",
        packs: [6, 0, 0, 0, 0, 0], // Rice demand = 6 packs > 4 packs in stock!
      },
    ],
    messages: [],
  };

  const closedRoom: Room = {
    store: "Ramesh Kirana",
    name: "Palm Grove",
    version: 1,
    packed: false,
    shop: structuredClone(shop),
    history: [],
    round: {
      id: 2,
      title: "Weekend round",
      deadline: now - 1000,
      closedAt: now - 1000,
      pickup: "Lobby",
      status: "Closed",
      collected: [],
      catalog: structuredClone(shop.products),
      rates: shop.products.map((p) => p.retail),
      orders: [
        { flat: "B-201", packs: [0, 1, 0, 0, 0, 0] },
        { flat: "B-202", packs: [0, 1, 0, 0, 0, 0] },
      ],
    },
    members: [],
    messages: [],
  };

  const daybookRows: DaybookEntry[] = [
    { id: "d1", type: "sale_cash", amount: 1500, source: "manual", date: today, created_at: now - 5000 },
    { id: "d2", type: "sale_upi", amount: 900, source: "round", date: today, created_at: now - 4000 },
    { id: "d3", type: "sale_cash", amount: 400, source: "khata", date: today, created_at: now - 3000 },
    { id: "d4", type: "sale_cash", amount: 2500, source: "manual", date: yesterday, created_at: now - 90000000 },
  ];

  const khataCustomers: Customer[] = [
    {
      _id: "c1",
      name: "Ramesh",
      phone: "9876543210",
      flat: "A-101",
      preferred_language: "hi",
      entries: [{ id: "e1", type: "credit", amount: 1200, note: "Bill", source: "manual", created_at: now - 10 * 86400000 }],
    },
    {
      _id: "c2",
      name: "Sita",
      phone: "",
      flat: "B-202",
      preferred_language: "te",
      entries: [{ id: "e2", type: "credit", amount: 800, note: "Bill", source: "manual", created_at: now - 18 * 86400000 }],
    },
    {
      _id: "c3",
      name: "Kiran",
      phone: "9811111111",
      flat: "C-103",
      preferred_language: "en",
      entries: [{ id: "e3", type: "credit", amount: 300, note: "Bill", source: "manual", created_at: now - 5 * 86400000 }],
    },
    {
      _id: "c4",
      name: "Manoj",
      phone: "9822222222",
      flat: "D-104",
      preferred_language: "en",
      entries: [{ id: "e4", type: "credit", amount: 200, note: "Bill", source: "manual", created_at: now - 2 * 86400000 }],
    },
    {
      _id: "c5",
      name: "Paid User",
      phone: "9833333333",
      flat: "E-105",
      preferred_language: "en",
      entries: [
        { id: "e5", type: "credit", amount: 500, note: "Old", source: "manual", created_at: now - 20 * 86400000 },
        { id: "e6", type: "payment", amount: 500, note: "Paid", source: "manual", created_at: now - 86400000 },
      ],
    },
  ];

  const publicOrders: PublicOrder[] = [
    {
      _id: "p1",
      store_id: "s1",
      slug: "ramesh-kirana",
      store: "Ramesh Kirana",
      name: "Walk-in",
      phone: "9999999999",
      flat: "",
      rawText: "2 kg atta",
      items: [],
      estimatedTotal: 120,
      status: "New",
      created_at: now,
      updated_at: now,
    },
    {
      _id: "p2",
      store_id: "s1",
      slug: "ramesh-kirana",
      store: "Ramesh Kirana",
      name: "Confirmed Buyer",
      phone: "9888888888",
      flat: "G-1",
      rawText: "oil",
      items: [],
      estimatedTotal: 160,
      status: "Confirmed",
      created_at: now - 1000,
      updated_at: now,
    },
  ];

  const summary = buildTodayFromSnapshot({
    now,
    storeName: "Ramesh Kirana",
    slug: "ramesh-kirana",
    upi: "ramesh@upi",
    spaces: [
      { _id: "SOC1", room: openRoom },
      { _id: "SOC2", room: closedRoom },
    ],
    masterProducts: shop.products,
    daybookRows,
    khataCustomers,
    publicOrders,
  });

  // 1. Today's collections
  assert.equal(summary.collections.daybookCash, 1900);
  assert.equal(summary.collections.daybookUpi, 900);
  assert.equal(summary.collections.khataReceived, 400);
  assert.equal(summary.collections.total, 2800);

  // 2. Pending deliveries & closing rounds
  assert.equal(summary.rounds.pendingDeliveries.length, 1);
  assert.equal(summary.rounds.pendingDeliveries[0].society, "Palm Grove");
  assert.equal(summary.rounds.pendingDeliveries[0].flatsPending, 2);
  assert.equal(summary.rounds.pendingPublicDeliveries, 1);
  assert.equal(summary.rounds.closingSoon.length, 1);
  assert.equal(summary.rounds.closingSoon[0].society, "Greenview");

  // 3. Low stock (Rice below demand, Atta below threshold)
  assert.equal(summary.lowStock.length, 2);
  assert.equal(summary.lowStock[0].name, "Basmati Rice");
  assert.equal(summary.lowStock[0].belowDemand, true);
  assert.equal(summary.lowStock[1].name, "Whole Wheat Atta");

  // 4. Udhaar outstanding & top 3 overdue
  assert.equal(summary.udhaar.outstanding, 2500);
  assert.equal(summary.udhaar.remindersDueCount, 4);
  assert.equal(summary.udhaar.topOverdue.length, 3);
  assert.equal(summary.udhaar.topOverdue[0].name, "Sita");
  assert.equal(summary.udhaar.topOverdue[0].whatsappUrl, "");
  assert.equal(summary.udhaar.topOverdue[1].name, "Ramesh");
  assert.match(summary.udhaar.topOverdue[1].whatsappUrl, /^https:\/\/wa\.me\/919876543210\?text=/);
  assert.match(decodeURIComponent(summary.udhaar.topOverdue[1].whatsappUrl), /upi:\/\/pay\?pa=ramesh%40upi/);

  // 5. Needs response
  assert.equal(summary.needsResponse.unlistedCount, 1);
  assert.equal(summary.needsResponse.newPublicOrdersCount, 1);
  assert.equal(summary.needsResponse.total, 2);

  // 6. Reorder summary (only Basmati Rice has shortfall: needed 30kg vs stock 20kg -> suggest 15kg @ cost 80 = 1200)
  assert.equal(summary.reorder.itemsToBuy, 1);
  assert.equal(summary.reorder.estimatedCost, 1200);
  assert.equal(summary.reorder.hasCosts, true);

  // 7. Slug for QR / store link
  assert.equal(summary.slug, "ramesh-kirana");

  // 8. Insights summary
  assert.equal(summary.insightsSummary.weekRevenue, 1120);
  assert.equal(summary.insightsSummary.completedRounds, 1);
  assert.equal(summary.insightsSummary.margin, 230);
});

test("buildTodayFromSnapshot returns clean empty states for a brand-new store", () => {
  const now = Date.UTC(2026, 11, 28, 12, 0, 0);
  const shop = initialShop();
  const room: Room = {
    store: "Fresh Store",
    name: "Fresh Store",
    version: 0,
    packed: false,
    shop,
    history: [],
    round: {
      id: 1,
      title: "Weekly essentials",
      deadline: now + 86400000,
      pickup: "Gate",
      status: "Open",
      collected: [],
    },
    members: [],
    messages: [],
  };

  const summary = buildTodayFromSnapshot({
    now,
    storeName: "Fresh Store",
    slug: "fresh-store",
    upi: "",
    spaces: [{ _id: "MASTER", room }],
    masterProducts: shop.products,
    daybookRows: [],
    khataCustomers: [],
    publicOrders: [],
  });

  assert.equal(summary.collections.total, 0);
  assert.equal(summary.rounds.pendingDeliveries.length, 0);
  assert.equal(summary.lowStock.length, 0);
  assert.equal(summary.udhaar.outstanding, 0);
  assert.equal(summary.udhaar.topOverdue.length, 0);
  assert.equal(summary.needsResponse.total, 0);
  assert.equal(summary.reorder.itemsToBuy, 0);
  assert.equal(summary.insightsSummary.weekRevenue, 0);
  assert.equal(summary.insightsSummary.margin, null);
});
