import { createServer } from "node:http";
import { test } from "node:test";
import assert from "node:assert/strict";
import { rooms } from "../backend/rooms";
import { extract } from "../backend/grocery";
import { compile, extraBill } from "../frontend/src/buying";
import { paymentFor } from "../backend/cashfree";

test("unlisted requests group Hindi/English variants, resolve via catalogue/source/decline, and auto-decline at cutoff", async (t) => {
  const server = createServer(rooms(":memory:"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const url = "http://127.0.0.1:" + address.port;

  const post = async (data: object) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    return { status: res.status, data: await res.json() };
  };

  const created = await post({
    action: "create",
    name: "Coord",
    flat: "COORD",
    society: "Palm Grove",
    store: "Sharma Kirana",
  });
  assert.equal(created.status, 200);
  const code = created.data.code;
  const coordToken = created.data.token;

  const resA = await post({ action: "join", code, name: "Rani", flat: "A-101" });
  const resB = await post({ action: "join", code, name: "Aman", flat: "A-102" });
  assert.equal(resA.status, 200);
  assert.equal(resB.status, 200);

  // 1. Resident A asks for "3 kg sugar", Resident B asks for "2 kg cheeni" (Hindi/Hinglish)
  const extA = await extract("3 kg sugar", "");
  const extB = await extract("2 kg cheeni", "");
  assert.equal(extA.items[0].product, -1);
  assert.equal(extA.items[0].normalizedName, "sugar");
  assert.equal(extB.items[0].normalizedName, "sugar");
  assert.equal(extA.items[0].quantity, 3);
  assert.equal(extB.items[0].quantity, 2);

  // Verify g -> kg normalization
  const extHalf = await extract("500 g sugar", "");
  assert.equal(extHalf.items[0].quantity, 0.5);
  assert.equal(extHalf.items[0].unit, "kg");
  assert.equal(extHalf.items[0].requestedQuantity, 500);
  assert.equal(extHalf.items[0].requestedUnit, "g");

  const addA = await post({
    action: "addUnlisted",
    code,
    token: resA.data.token,
    roundId: 1,
    items: [
      {
        originalText: extA.items[0].source,
        itemName: extA.items[0].itemName,
        normalizedName: extA.items[0].normalizedName,
        quantity: extA.items[0].quantity,
        unit: extA.items[0].unit,
        requestedQuantity: extA.items[0].requestedQuantity,
        requestedUnit: extA.items[0].requestedUnit,
      },
    ],
  });
  const addB = await post({
    action: "addUnlisted",
    code,
    token: resB.data.token,
    roundId: 1,
    items: [
      {
        originalText: extB.items[0].source,
        itemName: extB.items[0].itemName,
        normalizedName: extB.items[0].normalizedName,
        quantity: extB.items[0].quantity,
        unit: extB.items[0].unit,
        requestedQuantity: extB.items[0].requestedQuantity,
        requestedUnit: extB.items[0].requestedUnit,
      },
    ],
  });
  assert.equal(addA.status, 200);
  assert.equal(addB.status, 200);

  // Grouped sugar request = 5 kg across 2 flats & excluded from bill
  const waitingSugar = addB.data.round.requests.filter(
    (r: { normalizedName: string; status: string }) =>
      r.normalizedName === "sugar" && r.status === "unlisted",
  );
  assert.equal(waitingSugar.length, 2);
  assert.equal(
    waitingSugar.reduce((s: number, r: { quantity: number }) => s + r.quantity, 0),
    5,
  );
  assert.equal(extraBill(addB.data.round.requests), 0);

  // 2. Merchant clicks "Add to catalogue" for Sugar at ₹48/kg
  const catRes = await post({
    action: "resolveUnlisted",
    code,
    token: coordToken,
    roundId: 1,
    decision: "catalogue",
    normalizedName: "sugar",
    unit: "kg",
    revision: addB.data.shop.revision,
    product: {
      name: "Sugar",
      category: "Groceries",
      pack: 1,
      unit: "kg",
      retail: 48,
      stock: 20,
      threshold: 5,
      active: true,
      words: "sugar|cheeni",
      steps: [],
    },
  });
  assert.equal(catRes.status, 200);
  const sugarIdx = catRes.data.shop.products.findIndex(
    (p: { name: string }) => p.name === "Sugar",
  );
  assert.ok(sugarIdx >= 0);

  const reqsAfterCat = catRes.data.round.requests;
  assert.ok(reqsAfterCat.every((r: { status: string }) => r.status === "confirmed"));
  assert.ok(reqsAfterCat.every((r: { seen: boolean }) => r.seen === false));

  const { bill } = compile(
    catRes.data.members,
    undefined,
    catRes.data.shop.products,
  );
  const memberA = catRes.data.members.find((m: { flat: string }) => m.flat === "A-101");
  const memberB = catRes.data.members.find((m: { flat: string }) => m.flat === "A-102");
  assert.equal(memberA.packs[sugarIdx], 3);
  assert.equal(memberB.packs[sugarIdx], 2);
  assert.equal(bill(memberA.packs), 144);
  assert.equal(bill(memberB.packs), 96);

  // 3. Resident A requests "1 kg butter" -> Merchant clicks "Can't supply"
  await post({
    action: "addUnlisted",
    code,
    token: resA.data.token,
    roundId: 1,
    items: [
      {
        originalText: "1 kg butter",
        itemName: "Butter",
        normalizedName: "butter",
        quantity: 1,
        unit: "kg",
        requestedQuantity: 1,
        requestedUnit: "kg",
      },
    ],
  });
  const declinedRes = await post({
    action: "resolveUnlisted",
    code,
    token: coordToken,
    roundId: 1,
    decision: "decline",
    normalizedName: "butter",
    unit: "kg",
  });
  assert.equal(declinedRes.status, 200);
  const butterReq = declinedRes.data.round.requests.find(
    (r: { normalizedName: string }) => r.normalizedName === "butter",
  );
  assert.equal(butterReq.status, "declined");
  assert.equal(butterReq.decisionNote, "Not available");

  // 4. Resident B requests "2 kg paneer" -> Merchant clicks "Can source for this round" at ₹300/kg
  await post({
    action: "addUnlisted",
    code,
    token: resB.data.token,
    roundId: 1,
    items: [
      {
        originalText: "2 kg paneer",
        itemName: "Paneer",
        normalizedName: "paneer",
        quantity: 2,
        unit: "kg",
        requestedQuantity: 2,
        requestedUnit: "kg",
      },
    ],
  });
  const sourcedRes = await post({
    action: "resolveUnlisted",
    code,
    token: coordToken,
    roundId: 1,
    decision: "source",
    normalizedName: "paneer",
    unit: "kg",
    unitPrice: 300,
  });
  assert.equal(sourcedRes.status, 200);
  assert.equal(extraBill(sourcedRes.data.round.requests, "A-102"), 600);

  // 5. Resident A adds unanswered "1 kg poha", set deadline 200ms in future and let cut-off pass naturally
  await post({
    action: "addUnlisted",
    code,
    token: resA.data.token,
    roundId: 1,
    items: [
      {
        originalText: "1 kg poha",
        itemName: "Poha",
        normalizedName: "poha",
        quantity: 1,
        unit: "kg",
        requestedQuantity: 1,
        requestedUnit: "kg",
      },
    ],
  });
  const edited = await post({
    action: "editRound",
    code,
    token: coordToken,
    roundId: 1,
    title: "Weekly essentials",
    pickup: "Main gate",
    deadline: Date.now() + 200,
  });
  assert.equal(edited.status, 200);
  await new Promise((r) => setTimeout(r, 300));
  const afterCutoff = await post({ action: "read", code, token: resA.data.token });
  assert.equal(afterCutoff.status, 200);
  assert.equal(afterCutoff.data.round.status, "Closed");
  const pohaReq = afterCutoff.data.round.requests.find(
    (r: { normalizedName: string }) => r.normalizedName === "poha",
  );
  assert.equal(pohaReq.status, "declined");
  assert.equal(pohaReq.decisionNote, "Store did not confirm in time");
  assert.equal(pohaReq.seen, false);
  assert.equal(paymentFor(afterCutoff.data.round, "A-102"), 96 + 600);
});

test("fuzzy matching, brand-less matching, and low-stock substitutes work without inventing products", async () => {
  const brandless = await extract("2 kg aashirvaad whole wheat atta", "");
  assert.equal(brandless.items[0].product, 1);
  assert.equal(brandless.items[0].packs, 2);
  assert.equal(brandless.items[0].issue, "");

  const typo = await extract("1 kg tamaatar", "");
  assert.equal(typo.items[0].product, 4);

  const lowConfidence = await extract("2 kg quinoa", "");
  assert.equal(lowConfidence.items[0].product, -1);
  assert.equal(lowConfidence.items[0].issue, "unknown");
  assert.equal(lowConfidence.items[0].stockState, "unlisted");

  const lowStock = await extract("5 kg basmati rice", "", fetch, undefined, [0, 10, 10, 10, 10, 10]);
  assert.equal(lowStock.items[0].stockState, "low_or_out_of_stock");
  assert.equal(lowStock.items[0].substitute, 1);
});

test("full kirana catalogue seeds 38 items and broad dal returns all dal candidates", async () => {
  const { fullKiranaShop } = await import("../frontend/src/catalog");
  const full = fullKiranaShop();
  assert.equal(full.products.length, 38);
  const dal = await extract("1 kg dal", "", fetch, full.products);
  assert.equal(dal.items[0].issue, "choose");
  assert.ok((dal.items[0].candidates?.length || 0) >= 4);
  const onions = await extract("2 kg pyaaz", "", fetch, full.products);
  assert.equal(onions.items[0].packs, 2);
  assert.equal(onions.items[0].issue, "");
});

test("linked store workspace resolves unlisted items with fresh db.linked copies", async (t) => {
  const { roomApi } = await import("../backend/room-api");
  const { first } = await import("../backend/rounds");
  const { initialShop } = await import("../frontend/src/catalog");
  const storeData = new Map<string, ReturnType<typeof structuredClone>>();
  const storeRoom = {
    storeOwner: "merch-1",
    shop: initialShop(),
    round: first(),
    history: [],
    name: "Ramesh Kirana",
    store: "Ramesh Kirana",
    version: 1,
    packed: false,
    members: [{ name: "Ramesh", flat: "STORE", token: "t-store", packs: initialShop().products.map(() => 0), account: "merch-1", merchant: true, approved: true }],
    messages: [],
  };
  const socRoom = {
    storeOwner: "merch-1",
    storeCode: "STORE1",
    sharedInventory: true,
    shop: initialShop(),
    round: {
      ...first(),
      requests: [
        {
          id: "req-1",
          flat: "101",
          originalText: "3 kg sugar",
          itemName: "Sugar",
          normalizedName: "sugar",
          quantity: 3,
          unit: "kg" as const,
          requestedQuantity: 3,
          requestedUnit: "kg",
          status: "unlisted" as const,
        },
      ],
    },
    history: [],
    name: "Prernas's",
    store: "Ramesh Kirana",
    version: 1,
    packed: false,
    members: [
      { name: "Rani", flat: "101", token: "t-101", packs: initialShop().products.map(() => 0), account: "res-1", approved: true },
      { name: "Ramesh", flat: "STORE", token: "t-store", packs: initialShop().products.map(() => 0), account: "merch-1", merchant: true, approved: true },
    ],
    messages: [],
  };
  storeData.set("STORE1", storeRoom);
  storeData.set("SOC1", socRoom);

  const api = roomApi(":memory:", {
    async load(code) {
      const r = storeData.get(code);
      return r ? structuredClone(r) : undefined;
    },
    async linked(code) {
      return [...storeData.entries()]
        .filter(([, r]) => r.storeCode === code)
        .map(([c, r]) => ({ code: c, room: structuredClone(r) }));
    },
    async transaction(fn) {
      return fn();
    },
    async save(code, room) {
      storeData.set(code, structuredClone(room));
      return true;
    },
  });

  const server = createServer((req, res) => api(req, res, "merch-1", "merchant"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");

  const res = await fetch("http://127.0.0.1:" + addr.port, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "resolveUnlisted",
      code: "SOC1",
      roundId: 1,
      decision: "source",
      normalizedName: "sugar",
      unit: "kg",
      unitPrice: 52,
    }),
  });
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.round.requests[0].status, "confirmed");
  assert.equal(data.round.requests[0].unitPrice, 52);
  assert.equal((storeData.get("SOC1") as typeof socRoom).round.requests[0].status, "confirmed");
});

test("starting a new round archives messages to history and starts with fresh chat", async (t) => {
  const server = createServer(rooms(":memory:"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const post = async (data: object) =>
    (
      await fetch("http://127.0.0.1:" + addr.port, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })
    ).json();
  const created = await post({ action: "create", name: "Coord", flat: "COORD", society: "Grove", store: "Kirana" });
  await post({ action: "chat", code: created.code, token: created.token, text: "2 kg atta" });
  const fresh = await post({
    action: "newRound",
    code: created.code,
    token: created.token,
    roundId: 1,
    title: "Round Two",
    pickup: "Main gate",
    deadline: Date.now() + 86400000,
  });
  assert.equal(fresh.round.id, 2);
  assert.equal(fresh.messages.length, 0);
  assert.equal(fresh.history[0].messages.length, 1);
  assert.equal(fresh.history[0].messages[0].text, "2 kg atta");
});

test("parser fragments never enter requests or get marked Store did not confirm in time", async (t) => {
  const server = createServer(rooms(":memory:"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const post = async (data: object) =>
    (
      await fetch("http://127.0.0.1:" + addr.port, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })
    ).json();
  const created = await post({ action: "create", name: "Coord", flat: "COORD", society: "Grove", store: "Kirana" });
  const res = await post({ action: "join", code: created.code, name: "Rani", flat: "A-101" });
  await post({
    action: "addUnlisted",
    code: created.code,
    token: res.token,
    roundId: 1,
    items: [
      {
        originalText: "2 packs of basmati rice, total 10 kg",
        itemName: "Of Basmati Rice Total 10 Kg",
        normalizedName: "of basmati rice total 10 kg",
        quantity: 10,
        unit: "kg",
        requestedQuantity: 10,
        requestedUnit: "kg",
      },
    ],
  });
  const closed = await post({ action: "closeRound", code: created.code, token: created.token, roundId: 1 });
  assert.equal(closed.round.requests?.length || 0, 0);
});
