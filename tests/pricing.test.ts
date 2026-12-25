import { createServer } from "node:http";
import { test } from "node:test";
import assert from "node:assert/strict";
import { rooms } from "../backend/rooms";
import { roomApi } from "../backend/room-api";
import { first } from "../backend/rounds";
import { initialShop, suggestTiers } from "../frontend/src/catalog";
import { compile, tierProgress } from "../frontend/src/buying";
import { extract } from "../backend/grocery";

test("real group-buying pricing scales up/down across residents, supports mixed units, and locks at cutoff", async (t) => {
  const server = createServer(rooms(":memory:"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const url = "http://127.0.0.1:" + addr.port;
  const post = async (data: object) =>
    (
      await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })
    ).json();

  const coord = await post({
    action: "create",
    name: "Coord",
    flat: "COORD",
    society: "Palm Grove",
    store: "Sharma Kirana",
  });
  const resA = await post({ action: "join", code: coord.code, name: "Rani", flat: "A-101" });
  const resB = await post({ action: "join", code: coord.code, name: "Aman", flat: "A-102" });
  const resC = await post({ action: "join", code: coord.code, name: "Vikas", flat: "A-103" });

  // Add Sugar: retail Rs 40/kg, costPrice Rs 33/kg, tiers: 10+ Rs 37, 25+ Rs 35
  const sugarProduct = {
    name: "Sugar",
    category: "Staples",
    pack: 1,
    unit: "kg",
    retail: 40,
    costPrice: 33,
    stock: 60,
    threshold: 5,
    active: true,
    words: "sugar|cheeni",
    steps: [
      { min: 10, rate: 37 },
      { min: 25, rate: 35 },
    ],
  };
  const added = await post({
    action: "product",
    code: coord.code,
    token: coord.token,
    roundId: 1,
    index: 6,
    revision: 0,
    product: sugarProduct,
  });
  const sugarIdx = 6;
  let rev = added.shop.revision;
  const emptyPacks = () => added.shop.products.map(() => 0);

  // Resident A orders 12 kg, Resident B orders 4 kg -> total 16 kg -> tier 10+ = Rs 37/kg
  const packsA = emptyPacks();
  packsA[sugarIdx] = 12;
  await post({ action: "order", code: coord.code, token: resA.token, roundId: 1, revision: rev, packs: packsA });

  const packsB = emptyPacks();
  packsB[sugarIdx] = 4;
  const afterB = await post({ action: "order", code: coord.code, token: resB.token, roundId: 1, revision: rev, packs: packsB });

  const comp1 = compile(afterB.members, undefined, afterB.shop.products);
  assert.equal(comp1.counts[sugarIdx], 16);
  assert.equal(comp1.rates[sugarIdx], 37);
  assert.equal(comp1.bill(packsA), 444);
  assert.equal(comp1.saved(packsA), 36);
  assert.equal(comp1.bill(packsB), 148);
  assert.equal(comp1.saved(packsB), 12);
  assert.equal(comp1.saved(comp1.counts), 48);

  const prog1 = tierProgress(afterB.shop.products[sugarIdx], comp1.counts[sugarIdx]);
  assert.equal(prog1.nextTier?.min, 25);
  assert.equal(prog1.remaining, 9);

  // Remove B's order -> total drops to 12 kg -> stays Rs 37/kg
  packsB[sugarIdx] = 0;
  const afterRemoveB = await post({ action: "order", code: coord.code, token: resB.token, roundId: 1, revision: rev, packs: packsB });
  const comp2 = compile(afterRemoveB.members, undefined, afterRemoveB.shop.products);
  assert.equal(comp2.counts[sugarIdx], 12);
  assert.equal(comp2.rates[sugarIdx], 37);

  // Drop A below 10 kg (9 kg) -> returns to Rs 40/kg
  packsA[sugarIdx] = 9;
  const afterDropA = await post({ action: "order", code: coord.code, token: resA.token, roundId: 1, revision: rev, packs: packsA });
  const comp3 = compile(afterDropA.members, undefined, afterDropA.shop.products);
  assert.equal(comp3.counts[sugarIdx], 9);
  assert.equal(comp3.rates[sugarIdx], 40);
  assert.equal(comp3.bill(packsA), 360);
  assert.equal(comp3.saved(packsA), 0);

  // Add Resident C with 16 kg -> total 25 kg -> everyone moves to Rs 35/kg
  const packsC = emptyPacks();
  packsC[sugarIdx] = 16;
  const afterC = await post({ action: "order", code: coord.code, token: resC.token, roundId: 1, revision: rev, packs: packsC });
  const comp4 = compile(afterC.members, undefined, afterC.shop.products);
  assert.equal(comp4.counts[sugarIdx], 25);
  assert.equal(comp4.rates[sugarIdx], 35);
  assert.equal(comp4.bill(packsA), 315);
  assert.equal(comp4.bill(packsC), 560);
  assert.equal(comp4.saved(comp4.counts), 125);

  // Mixed units: Resident B adds 500 g (0.5 kg) while A=0.5? Reset C=0, A=1 kg, B=0.5 kg -> 1.5 kg
  packsC[sugarIdx] = 0;
  await post({ action: "order", code: coord.code, token: resC.token, roundId: 1, revision: rev, packs: packsC });
  const ext500 = await extract("500 g sugar", "", fetch, afterC.shop.products);
  assert.equal(ext500.items[0].quantity, 0.5);
  packsA[sugarIdx] = 1;
  await post({ action: "order", code: coord.code, token: resA.token, roundId: 1, revision: rev, packs: packsA });
  packsB[sugarIdx] = ext500.items[0].quantity!;
  const afterMixed = await post({ action: "order", code: coord.code, token: resB.token, roundId: 1, revision: rev, packs: packsB });
  const compMixed = compile(afterMixed.members, undefined, afterMixed.shop.products);
  assert.equal(compMixed.counts[sugarIdx], 1.5);
  assert.equal(compMixed.rates[sugarIdx], 40);
  assert.equal(compMixed.bill(packsB), 20);

  // Re-add 9 kg on C (total 10.5 kg -> tier 10+ = Rs 37/kg) then lock at cut-off
  packsC[sugarIdx] = 9;
  await post({ action: "order", code: coord.code, token: resC.token, roundId: 1, revision: rev, packs: packsC });
  const closed = await post({ action: "closeRound", code: coord.code, token: coord.token, roundId: 1 });
  assert.equal(closed.round.status, "Closed");
  assert.equal(closed.round.rates[sugarIdx], 37);

  // Changing catalogue after cut-off does not alter locked round bills
  await post({
    action: "product",
    code: coord.code,
    token: coord.token,
    roundId: 1,
    index: sugarIdx,
    revision: rev,
    product: { ...sugarProduct, retail: 60, steps: [{ min: 10, rate: 55 }] },
  });
  const afterEdit = await post({ action: "read", code: coord.code, token: resA.token });
  const lockedComp = compile(afterEdit.round.orders, afterEdit.round.rates, afterEdit.round.catalog);
  assert.equal(lockedComp.rates[sugarIdx], 37);
  assert.equal(lockedComp.bill(packsA), 37);
});

test("costPrice is hidden from residents and tier validation + defaults work", async (t) => {
  assert.deepEqual(suggestTiers(100), [
    { min: 25, rate: 94 },
    { min: 50, rate: 90 },
  ]);
  assert.deepEqual(suggestTiers(500, 5, "kg"), [
    { min: 25, rate: 94 },
    { min: 50, rate: 90 },
  ]);

  const base = initialShop();
  base.products[0].costPrice = 410;
  const store = new Map([[
    "SOC1",
    {
      shop: base,
      round: first(),
      history: [],
      name: "Palm Grove",
      store: "Kirana",
      version: 1,
      packed: false,
      members: [
        { name: "Rani", flat: "101", token: "t1", packs: base.products.map(() => 0), account: "res1", approved: true },
        { name: "Ramesh", flat: "STORE", token: "t2", packs: base.products.map(() => 0), account: "merch1", merchant: true, approved: true },
      ],
      messages: [],
    },
  ]]);

  const api = roomApi(":memory:", {
    async load(code) {
      const r = store.get(code);
      return r ? structuredClone(r) : undefined;
    },
    async save(code, room) {
      store.set(code, structuredClone(room));
      return true;
    },
  });

  let currentRole = "resident";
  let currentAccount = "res1";
  const server = createServer((req, res) => api(req, res, currentAccount, currentRole));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");

  const resView = await (
    await fetch("http://127.0.0.1:" + addr.port, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read", code: "SOC1" }),
    })
  ).json();
  assert.equal(resView.shop.products[0].costPrice, undefined);

  currentRole = "merchant";
  currentAccount = "merch1";
  const merchView = await (
    await fetch("http://127.0.0.1:" + addr.port, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read", code: "SOC1" }),
    })
  ).json();
  assert.equal(merchView.shop.products[0].costPrice, 410);
});

test("base-quantity tiers (Basmati 5 kg pack) scale by real kg, migrate old shops, and reopen recomputes prices", async (t) => {
  const server = createServer(rooms(":memory:"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const url = "http://127.0.0.1:" + addr.port;
  const post = async (data: object) =>
    (
      await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })
    ).json();

  const coord = await post({
    action: "create",
    name: "Coord",
    flat: "COORD",
    society: "Palm Grove",
    store: "Ramesh Kirana",
  });
  const vikas = await post({ action: "join", code: coord.code, name: "Vikas", flat: "101" });
  const rani = await post({ action: "join", code: coord.code, name: "Rani", flat: "102" });
  const aman = await post({ action: "join", code: coord.code, name: "Aman", flat: "103" });

  // Basmati Rice is index 0: 5 kg pack, Rs 500 (Rs 100/kg), tiers 25 kg -> Rs 94/kg, 50 kg -> Rs 90/kg
  const basmati = coord.shop.products[0];
  assert.equal(basmati.pack, 5);
  assert.equal(basmati.baseUnit, "kg");
  assert.equal(basmati.packSize, 5);
  assert.deepEqual(basmati.steps, [
    { min: 25, rate: 94 },
    { min: 50, rate: 90 },
  ]);

  const empty = () => coord.shop.products.map(() => 0);
  const pVikas = empty();
  pVikas[0] = 4; // 4 packs = 20 kg
  await post({ action: "order", code: coord.code, token: vikas.token, roundId: 1, packs: pVikas });

  const pRani = empty();
  pRani[0] = 2; // 2 packs = 10 kg
  const afterRani = await post({ action: "order", code: coord.code, token: rani.token, roundId: 1, packs: pRani });

  // Total 30 kg >= 25 kg -> Rs 94/kg (Rs 470 per 5 kg pack)
  const comp30 = compile(afterRani.members, undefined, afterRani.shop.products);
  assert.equal(comp30.counts[0], 6);
  assert.equal(comp30.baseCounts[0], 30);
  assert.equal(comp30.baseRates[0], 94);
  assert.equal(comp30.rates[0], 470);
  assert.equal(comp30.bill(pVikas), 1880);
  assert.equal(comp30.saved(pVikas), 120);
  assert.equal(comp30.bill(pRani), 940);
  assert.equal(comp30.saved(pRani), 60);
  assert.equal(comp30.saved(comp30.counts), 180);

  // Remove Rani -> 20 kg total -> back to Rs 100/kg, 5 kg more unlocks Rs 94/kg
  pRani[0] = 0;
  const afterDropRani = await post({ action: "order", code: coord.code, token: rani.token, roundId: 1, packs: pRani });
  const comp20 = compile(afterDropRani.members, undefined, afterDropRani.shop.products);
  assert.equal(comp20.baseCounts[0], 20);
  assert.equal(comp20.baseRates[0], 100);
  assert.equal(comp20.rates[0], 500);
  const prog20 = tierProgress(afterDropRani.shop.products[0], comp20.baseCounts[0]);
  assert.equal(prog20.remaining, 5);
  assert.equal(prog20.nextTier?.rate, 94);

  // Third flat orders 7 packs (35 kg) -> total 55 kg -> moves everyone to Rs 90/kg (Rs 450/pack)
  const pAman = empty();
  pAman[0] = 7;
  const afterAman = await post({ action: "order", code: coord.code, token: aman.token, roundId: 1, packs: pAman });
  const comp55 = compile(afterAman.members, undefined, afterAman.shop.products);
  assert.equal(comp55.baseCounts[0], 55);
  assert.equal(comp55.baseRates[0], 90);
  assert.equal(comp55.rates[0], 450);

  // Close round -> rates lock at 450
  const closed1 = await post({ action: "closeRound", code: coord.code, token: coord.token, roundId: 1 });
  assert.equal(closed1.round.status, "Closed");
  assert.equal(closed1.round.rates[0], 450);

  // Reopen round -> discards locked rates & recomputes live when orders drop
  const reopened = await post({
    action: "reopen",
    code: coord.code,
    token: coord.token,
    roundId: 1,
    title: "Weekly essentials",
    pickup: "Main gate",
    deadline: Date.now() + 86400000,
  });
  assert.equal(reopened.round.status, "Open");
  assert.equal(reopened.round.rates, undefined);
  assert.equal(reopened.round.catalog, undefined);

  // Aman cancels, leaving only Vikas (20 kg) -> recomputes back to Rs 100/kg and locks at 500 on close
  pAman[0] = 0;
  await post({ action: "order", code: coord.code, token: aman.token, roundId: 1, packs: pAman });
  const closed2 = await post({ action: "closeRound", code: coord.code, token: coord.token, roundId: 1 });
  assert.equal(closed2.round.rates[0], 500);

  // Legacy shop migration + reopen old closed round
  const legacyShop = initialShop();
  delete legacyShop.products[0].baseUnit;
  delete legacyShop.products[0].packSize;
  legacyShop.products[0].steps = [{ min: 10, rate: 470 }, { min: 20, rate: 440 }];
  const legacyStore = new Map([[
    "OLD1",
    {
      shop: legacyShop,
      round: { ...first(), status: "Closed" as const, rates: [500, 60, 160, 64, 40, 150], catalog: structuredClone(legacyShop.products), orders: [{ flat: "101", packs: [6, 0, 0, 0, 0, 0] }] },
      history: [],
      name: "Old Society",
      store: "Old Kirana",
      version: 1,
      packed: false,
      members: [
        { name: "Coord", flat: "COORD", token: "c1", packs: [0, 0, 0, 0, 0, 0], account: "c1", coordinator: true, approved: true },
        { name: "Vikas", flat: "101", token: "r1", packs: [6, 0, 0, 0, 0, 0], account: "r1", approved: true },
      ],
      messages: [],
    },
  ]]);
  const legacyApi = roomApi(":memory:", {
    async load(c) { const r = legacyStore.get(c); return r ? structuredClone(r) : undefined; },
    async save(c, r) { legacyStore.set(c, structuredClone(r)); return true; },
  });
  const legacyServer = createServer((req, res) => legacyApi(req, res, "c1", "coordinator"));
  await new Promise<void>((resolve) => legacyServer.listen(0, "127.0.0.1", resolve));
  t.after(() => legacyServer.close());
  const lAddr = legacyServer.address();
  assert.ok(lAddr && typeof lAddr === "object");
  const reopenedOld = await (
    await fetch("http://127.0.0.1:" + lAddr.port, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "reopen",
        code: "OLD1",
        roundId: 1,
        title: "Weekly essentials",
        pickup: "Main gate",
        deadline: Date.now() + 86400000,
      }),
    })
  ).json();
  assert.equal(reopenedOld.round.status, "Open");
  assert.equal(reopenedOld.round.rates, undefined);
  assert.equal(reopenedOld.shop.products[0].baseUnit, "kg");
  assert.equal(reopenedOld.shop.products[0].packSize, 5);
  assert.deepEqual(reopenedOld.shop.products[0].steps, [
    { min: 25, rate: 94 },
    { min: 50, rate: 90 },
  ]);
  const recomputedOld = compile(reopenedOld.members, undefined, reopenedOld.shop.products);
  assert.equal(recomputedOld.baseCounts[0], 30);
  assert.equal(recomputedOld.baseRates[0], 94);
  assert.equal(recomputedOld.rates[0], 470);
});
