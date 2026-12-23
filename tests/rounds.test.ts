import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { rooms } from "../backend/rooms";
import { refresh, first } from "../backend/rounds";
import { compile } from "../frontend/src/buying";
import { sum } from "../frontend/src/round";

test("expired rounds freeze totals and prices once", () => {
  const state = {
    round: first(),
    history: [],
    members: [{ flat: "A", packs: [20, 0, 0, 0, 0, 0] }],
    packed: false,
  };
  state.round.deadline = Date.now() - 1;
  assert.ok(refresh(state));
  assert.equal(state.round.status, "Closed");
  assert.equal(state.round.rates?.[0], 440);
  state.members[0].packs[0] = 0;
  assert.equal(state.round.orders?.[0].packs[0], 20);
  assert.equal(refresh(state), false);
});
test("compile confirmed orders, reopen, hand out bags and archive safely", async (t) => {
  const server = createServer(rooms(":memory:"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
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
  const a = await post({
    action: "create",
    name: "Asha",
    flat: "A1",
    society: "Palm Grove",
    store: "Kirana",
  });
  const b = await post({
    action: "join",
    code: a.code,
    name: "Raj",
    flat: "B2",
  });
  const call = (action: string, extra = {}) =>
    post({ action, roundId: 1, code: a.code, token: a.token, ...extra });
  const config = {
    deadline: Date.now() + 7200000,
    title: "Weekend",
    pickup: "Lobby",
  };
  assert.ok((await call("editRound", { ...config, deadline: 1 })).error);
  assert.equal((await call("editRound", config)).round.title, "Weekend");
  await call("order", { packs: [9, 1, 0, 0, 0, 0] });
  const group = await call("order", {
    token: b.token,
    packs: [1, 0, 0, 1, 0, 0],
  });
  const { rates, counts, bill, flats } = compile(group.members);
  assert.equal(rates[0], 470);
  assert.equal(sum(flats.map((f) => bill(f.packs))), bill(counts));
  assert.equal((await call("plan", config)).next.pickup, "Lobby");
  assert.ok((await call("newRound", config)).error);
  const locked = await call("closeRound");
  assert.equal(locked.round.orders.length, 2);
  assert.ok((await call("order", { packs: [0, 0, 0, 0, 0, 0] })).error);
  assert.equal((await call("reopen", config)).round.status, "Open");
  await call("closeRound");
  await call("pack", { packed: true });
  assert.ok((await call("finish")).error);
  await call("collect", { flat: "A1", done: true });
  assert.ok((await call("pack", { packed: false })).error);
  await call("collect", { flat: "B2", done: true });
  assert.equal((await call("finish")).round.status, "Completed");
  const fresh = await call("newRound", config);
  assert.equal(fresh.history[0].rates[0], 470);
  assert.equal(fresh.history[0].orders.length, 2);
  assert.equal(fresh.round.id, 2);
  assert.equal(compile(fresh.members).flats.length, 0);
  assert.ok((await call("order", { packs: [1, 0, 0, 0, 0, 0] })).error);
});
