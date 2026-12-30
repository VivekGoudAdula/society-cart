import assert from "node:assert/strict";
import { test } from "node:test";
import { testMongo } from "./test-mongo.mjs";
import { connect } from "./database";
import {
  billChoices,
  issueBill,
  readBill,
  revokeBill,
  emailPayload,
  saveBillContact,
} from "./bills";
import { delivery, printable } from "../frontend/src/billLanguage";
import { initialShop } from "../frontend/src/catalog";
import { first } from "./rounds";

test("merchant bills are store scoped, accurate, revocable and safe to share", async (t) => {
  const mongo = await testMongo();
  t.after(() => mongo.stop());
  const uri = new URL(mongo.getUri());
  uri.searchParams.set("retryWrites", "false");
  const connection = await connect(uri.href, "bill_test");
  t.after(() => connection.client.close());
  const db = connection.db;
  const owner = "shop",
    store = "Test Shop",
    now = Date.now();
  const shop = initialShop();
  shop.products[0] = { ...shop.products[0], retail: 500, costPrice: 300 };
  const round = {
    ...first(),
    status: "Packed",
    closedAt: now,
    catalog: shop.products,
    rates: shop.products.map(() => 470),
    orders: [
      { flat: "101", packs: [2] },
      { flat: "202", packs: [1] },
    ],
    requests: [
      {
        flat: "101",
        status: "confirmed",
        itemName: "Clove",
        quantity: 2,
        unit: "kg",
        unitPrice: 10,
      },
    ],
  };
  const room = {
    store,
    shop,
    storeOwner: owner,
    round,
    history: [],
    members: [
      { flat: "101", name: "Test One", account: "one" },
      { flat: "202", name: "Other Flat" },
    ],
  };
  await db.collection("societies").insertOne({ _id: "space", room });
  await db
    .collection("users")
    .insertOne({ _id: "one", role: "resident", email: "one@example.test" });
  await db
    .collection("merchantSettings")
    .insertOne({ _id: owner, upi: "test@bank" });
  await db.collection("publicOrders").insertOne({
    _id: "order",
    store_id: owner,
    store,
    created_at: now,
    name: "Visitor",
    flat: "",
    phone: "9876543210",
    items: [
      {
        kind: "matched",
        name: "Rice",
        pack: 5,
        unit: "kg",
        quantity: 2,
        unitPrice: 500,
        lineTotal: 1000,
      },
      {
        kind: "requested",
        itemName: "Herb",
        requestedQuantity: 1,
        requestedUnit: "kg",
      },
    ],
  });
  await db.collection("khataCustomers").insertOne({
    _id: "cust",
    store_id: owner,
    name: "Test 🌼",
    preferred_language: "te",
    phone: "+91 98765 43210",
    flat: "102",
    entries: [
      {
        id: "credit",
        type: "credit",
        created_at: now,
        amount: 500,
        note: "private",
      },
      { id: "pay", type: "payment", created_at: now + 1, amount: 200 },
    ],
  });
  assert.equal((await billChoices(db, owner)).length, 5);
  assert.deepEqual(await billChoices(db, "other"), []);
  const flat = { kind: "flat", id: "space", round: 1, flat: "101" } as const;
  assert.equal(await issueBill(db, "other", flat), null);
  const issued = (await issueBill(db, owner, flat))!;
  // A legacy closed round can lack a resident account reference.
  await db.collection('societies').updateOne({_id:'space'},{$set:{'room.billRecipients.1':[{flat:'101',name:'Test One'}]}})
  const legacy=(await issueBill(db,owner,flat))!
  assert.equal(legacy.phone,'')
  assert.equal(await saveBillContact(db,'other',legacy.token,'9876543210','one@example.test'),false)
  assert.equal(await saveBillContact(db,owner,legacy.token,'123',''),false)
  assert.equal(await saveBillContact(db,owner,legacy.token,'9876543210','one@example.test'),true)
  assert.equal((await issueBill(db,owner,flat))?.phone,'919876543210')
  await db.collection('societies').updateOne({_id:'space'},{$unset:{'room.billRecipients':1}})
  await db.collection('khataCustomers').insertOne({_id:'linked',store_id:owner,name:'Test One',flat:'101',
    phone:'9876543210',email:'one@example.test',preferred_language:'hi',entries:[]})
  assert.equal((await issueBill(db,owner,flat))?.phone,'919876543210')
  await db.collection('khataCustomers').deleteOne({_id:'linked'})
  assert.match(issued.token, /^[0-9a-f]{48}$/);
  assert.equal(issued.token, (await issueBill(db, owner, flat))?.token);
  assert.equal(issued.bill.total, 960);
  assert.equal(issued.bill.savings, 60);
  assert.ok(
    delivery(issued, "https://example.test").mail.startsWith(
      "mailto:one@example.test?",
    ),
  );
  assert.equal(delivery(issued, "https://example.test").whatsapp, "");
  await db
    .collection("users")
    .updateOne({ _id: "one" }, { $set: { phone: "919876543210" } });
  const refreshed = (await issueBill(db, owner, flat))!;
  assert.equal(
    new URL(delivery(refreshed, "https://example.test").whatsapp).pathname,
    "/919876543210",
  );
  assert.equal(
    await emailPayload(db, "other", issued.token, "one@example.test"),
    null,
  );
  assert.equal(
    await emailPayload(db, owner, issued.token, "wrong@example.test"),
    null,
  );
  const email = await emailPayload(db, owner, issued.token, "one@example.test");
  assert.ok(email && email !== "limited" && email.to === "one@example.test");
  assert.equal(
    await emailPayload(db, owner, issued.token, "one@example.test"),
    "limited",
  );
  const visible = await readBill(db, issued.token);
  assert.doesNotMatch(
    JSON.stringify(visible),
    /costPrice|margin|email|example.test|Other Flat|phone|account|store_id|token|private/,
  );
  assert.match(printable(visible!).pay, /am=960/);
  await db.collection("societies").updateOne(
    { _id: "space" },
    {
      $set: {
        "room.round.payments.101": "Paid",
        "room.round.status": "Closed",
      },
    },
  );
  assert.equal((await readBill(db, issued.token))?.due, 0);
  assert.equal(await issueBill(db, owner, { ...flat, flat: "202" }), null);
  assert.equal(await revokeBill(db, "other", issued.token), false);
  assert.equal(await revokeBill(db, owner, issued.token), true);
  assert.equal(await readBill(db, issued.token), null);
  assert.equal(
    await emailPayload(db, owner, issued.token, "one@example.test"),
    null,
  );
  assert.notEqual((await issueBill(db, owner, flat))?.token, issued.token);
  const order = (await issueBill(db, owner, { kind: "order", id: "order" }))!;
  assert.equal(order.bill.total, 1000);
  assert.equal(order.bill.lines[1].amount, null);
  const entry = (await issueBill(db, owner, { kind: "entry", id: "credit" }))!;
  assert.equal(entry.bill.due, 300);
  assert.equal(
    (await issueBill(db, owner, { kind: "entry", id: "pay" }))?.bill.paid,
    200,
  );
  const link = new URL(delivery(entry, "https://example.test").whatsapp);
  assert.equal(link.pathname, "/919876543210");
  assert.match(link.searchParams.get("text")!, /నమస్కారం Test 🌼.*₹300.*\/b\//s);
  assert.doesNotMatch(
    JSON.stringify(await readBill(db, entry.token)),
    /private|phone|98765|entries/,
  );
  await db.collection("khataCustomers").deleteOne({ _id: "cust" });
  assert.equal(await readBill(db, entry.token), null);
});
