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
    { min: 10, rate: 93 },
    { min: 25, rate: 88 },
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
