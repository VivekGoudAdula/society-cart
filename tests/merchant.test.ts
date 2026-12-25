import { test } from "node:test";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { rooms } from "../backend/rooms";
import { compile } from "../frontend/src/buying";
import { extract } from "../backend/grocery";
import { combine } from "../frontend/src/grocery";

test("merchant edits reach resident matching, pricing, stock, packing and archived bills", async (t) => {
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
  let revision = 0;
  async function send(action: string, extra = {}) {
    const result = await post({
      action,
      token: a.token,
      code: a.code,
      roundId: 1,
      revision,
      ...extra,
    });
    if (!result.error) revision = result.shop.revision;
    return result;
  }
  const profile = {
    name: "Local Kirana",
    description: "Seasonal items",
    hours: "8 to 8",
    open: false,
  };
  assert.equal((await send("profile", profile)).store, profile.name);
  assert.ok((await send("order", { packs: [1, 0, 0, 0, 0, 0] })).error);
  await send("profile", { ...profile, open: true });
  const product = {
    name: "Brown Sugar",
    pack: 500,
    unit: "g",
    category: "Staples",
    stock: 12,
    retail: 42,
    threshold: 3,
    steps: [{ min: 1, rate: 78 }],
    active: true,
  };
  const added = await send("product", { index: 6, product });
  assert.equal(added.members[0].packs.length, 7);
  const items = added.shop.products;
  const match = await extract("1 kg brown sugar", "", fetch, items);
  const packs = combine(match.items, items);
  assert.deepEqual(packs, [0, 0, 0, 0, 0, 0, 2]);
  const ordered = await send("order", { packs });
  assert.equal(compile(ordered.members, undefined, items).bill(packs!), 78);
  assert.ok(
    (await send("stock", { index: 6, change: -11, reason: "damage" })).error,
  );
  assert.ok(
    (
      await send("product", {
        index: 6,
        product: { ...product, active: false },
      })
    ).error,
  );
  assert.ok(
    (
      await send("product", {
        index: 6,
        product: { ...product, steps: [{ min: 1, rate: 86 }] },
      })
    ).error,
  );
  assert.ok(
    (await send("product", { index: 6, product: { ...product, steps: [] } }))
      .error,
  );
  await send("stock", { index: 6, change: 1, reason: "Delivery" });
  await send("closeRound");
  assert.deepEqual(
    (await send("checkBag", { flat: "A1", ready: true })).round.prepared,
    ["A1"],
  );
  const packed = await send("pack", { packed: true });
  assert.equal(packed.shop.products[6].stock, 11);
  const extended = await send("product", {
    index: 7,
    product: { ...product, name: "White Sugar" },
  });
  assert.equal(extended.members[0].packs.length, 8);
  const locked = compile(
    extended.members,
    extended.round.rates,
    extended.round.catalog,
  );
  assert.equal(locked.bill(extended.members[0].packs), 78);
  assert.equal(locked.saved(extended.members[0].packs), 6);
  assert.ok((await send("pack", { packed: true })).error);
  assert.equal(
    (await send("pack", { packed: false })).shop.products[6].stock,
    13,
  );
  await send("pack", { packed: true });
  await send("collect", { flat: "A1", done: true });
  await send("finish");
  await send("product", {
    index: 6,
    product: { ...product, retail: 52, steps: [], active: false },
  });
  const next = await send("newRound", {
    title: "Next",
    pickup: "Gate",
    deadline: Date.now() + 3600000,
  });
  assert.equal(next.history[0].catalog[6].retail, 42);
  assert.equal(next.history[0].rates[6], 39);
  assert.equal(next.shop.products[6].stock, 11);
  assert.equal(next.members[0].packs.length, 8);
  assert.ok((await send("order", { roundId: 2, packs: [...packs!, 0] })).error);
});
