import test from "node:test";
import assert from "node:assert/strict";
import { buildDemoFixtures, buildDemoProducts, DEMO_ACCOUNTS, DEMO_PASSWORD } from "../backend/demo";
import { buildTodayFromSnapshot } from "../backend/today";

test("demo credentials, products, and fixtures match Phase 9 requirements", () => {
  assert.ok(DEMO_PASSWORD.length >= 15 && DEMO_PASSWORD.length <= 128);
  const roles = new Set(DEMO_ACCOUNTS.map((a) => a.role));
  assert.deepEqual(roles, new Set(["merchant", "coordinator", "resident"]));

  const products = buildDemoProducts();
  const rice = products[0];
  assert.equal(rice.name, "Basmati Rice");
  assert.equal(rice.pack, 5);
  assert.equal(rice.unit, "kg");
  assert.equal(rice.retail, 500);
  assert.deepEqual(
    rice.steps.map((s) => s.min),
    [25, 50],
  );
  assert.ok(products.some((p) => p.name === "Sugar"));
  assert.ok(products.some((p) => p.name === "Urad Dal"));
  assert.ok(products.some((p) => p.name === "Whole Wheat Atta"));

  const now = Date.UTC(2026, 11, 28, 12, 0, 0);
  const fixtures = buildDemoFixtures(
    "merchant-1",
    "Ramesh Kirana (Demo)",
    "ramesh-kirana-demo",
    products,
    { rice: 0, atta: 1, oil: 2, milk: 3, tomato: 4, toor: 5, sugar: 6, urad: 7 },
    now,
  );

  // 8 labelled Khata customers with EN/HI/TE and 15-30d overdue accounts
  assert.equal(fixtures.khataCustomers.length, 8);
  assert.ok(fixtures.khataCustomers.every((c) => c.isDemo === true));
  const langs = new Set(fixtures.khataCustomers.map((c) => c.preferred_language));
  assert.deepEqual(langs, new Set(["en", "hi", "te"]));

  // Multiple Daybook days, all marked demo
  const uniqueDays = new Set(fixtures.daybookEntries.map((e) => e.date));
  assert.ok(uniqueDays.size >= 4);
  assert.ok(fixtures.daybookEntries.every((e) => e.isDemo === true));

  // Two completed rounds + one open round with 2 unlisted requests
  assert.equal(fixtures.history.length, 2);
  assert.ok(fixtures.history.every((r) => r.status === "Completed" && r.isDemo === true));
  assert.equal(fixtures.openRound.status, "Open");
  assert.equal(fixtures.openRound.isDemo, true);
  assert.equal(fixtures.openRound.requests?.length, 2);
  assert.ok(fixtures.openRound.requests?.every((r) => r.status === "unlisted" && r.isDemo === true));

  // Public store orders all marked demo
  assert.ok(fixtures.publicOrders.length >= 1);
  assert.ok(fixtures.publicOrders.every((o) => o.isDemo === true));

  // Verify Today integration highlights low-stock items, Reorder need, overdue Udhaar, and week revenue
  const demoRoom = {
    store: "Ramesh Kirana (Demo)",
    name: "Greenview Residency (Demo)",
    isDemo: true,
    version: 1,
    packed: false,
    shop: { description: "", hours: "", open: true, revision: 1, log: [], products },
    round: fixtures.openRound,
    history: fixtures.history,
    members: Object.entries(fixtures.openOrders).map(([flat, packs]) => ({
      name: flat,
      flat,
      token: flat,
      packs,
      approved: true,
    })),
    messages: [],
  };

  const todaySummary = buildTodayFromSnapshot({
    now,
    storeName: "Ramesh Kirana (Demo)",
    slug: "ramesh-kirana-demo",
    upi: "ramesh.kirana@okicici",
    spaces: [{ _id: "DEMO24", room: demoRoom }],
    masterProducts: products,
    daybookRows: fixtures.daybookEntries,
    khataCustomers: fixtures.khataCustomers,
    publicOrders: fixtures.publicOrders,
  });

  assert.equal(todaySummary.hasDemoData, true);
  assert.ok(todaySummary.lowStock.length >= 2);
  assert.ok(todaySummary.udhaar.topOverdue[0].days >= 20);
  assert.equal(todaySummary.needsResponse.unlistedCount, 2);
  assert.ok(todaySummary.needsResponse.newPublicOrdersCount >= 1);
  assert.ok(todaySummary.reorder.itemsToBuy >= 1);
  assert.ok(todaySummary.insightsSummary.weekRevenue > 0);
});
