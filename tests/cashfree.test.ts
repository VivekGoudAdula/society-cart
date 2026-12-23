import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { rooms } from "../backend/rooms";
import { ticket, sandbox } from "../backend/cashfree";
test("sandbox verifies order identity, amount and currency", async () => {
  const t = ticket(42);
  const valid = {
    order_id: t.id,
    order_amount: 42,
    order_currency: "INR",
    order_status: "PAID",
  };
  const check = (data: object) =>
    sandbox({ id: "fake", secret: "fake" }, t, false, async () =>
      Response.json({ ...valid, ...data }),
    );
  assert.equal((await check({})).status, "Paid");
  for (const data of [
    { order_id: "other" },
    { order_currency: "USD" },
    { order_amount: 1 },
  ])
    await assert.rejects(check(data));
});
test("cashfree checkout derives amount from locked order and verifies only on server", async (t) => {
  let approved = false;
  const ids = new Set();
  const server = createServer(
    rooms(
      ":memory:",
      async (_keys, order) => {
        assert.equal(order.amount, 500);
        ids.add(order.id);
        return approved
          ? { status: "Paid" }
          : { status: "Pending", session: "dummy-session" };
      },
      () => ({ id: "TEST", secret: "fake" }),
    ),
  );
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const post = async (data: object) =>
    (
      await fetch("http://127.0.0.1:" + address.port, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })
    ).json();
  const user = await post({
    action: "create",
    name: "Test",
    flat: "A1",
    society: "Demo",
    store: "Demo",
  });
  const send = (action: string, params = {}) =>
    post({ code: user.code, token: user.token, roundId: 1, action, ...params });
  await send("order", { packs: [1, 0, 0, 0, 0, 0] });
  assert.ok((await send("checkout")).error);
  await send("closeRound");
  assert.equal(
    (await send("checkout", { amount: 1, status: "Paid" })).status,
    "Pending",
  );
  assert.equal((await send("checkout")).session, "dummy-session");
  assert.equal((await send("verifyPayment")).status, "Pending");
  assert.ok((await send("reopen")).error);
  approved = true;
  assert.equal((await send("verifyPayment")).status, "Paid");
  assert.equal(ids.size, 1);
  const result = await send("read");
  assert.equal(result.round.payments.A1, "Paid");
  assert.ok(!JSON.stringify(result).includes("dummy-session"));
});
