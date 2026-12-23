import { createServer } from "node:http";
import { test } from "node:test";
import assert from "node:assert/strict";
import { rooms } from "../backend/rooms";
test("two neighbours share messages and orders only in the invited room", async (t) => {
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
    flat: "A-1",
    society: "Palm Grove",
    store: "Kirana",
  });
  const code = a.code;
  const b = await post({ action: "join", code, name: "Raj", flat: "A-2" });
  assert.equal(b.members.length, 2);
  assert.ok(
    (await post({ action: "join", code, name: "Duplicate", flat: "A1" })).error,
  );
  const first = { code, token: a.token },
    second = { code, token: b.token };
  await post({ ...first, action: "chat", text: "5 kg rice" });
  const messages = await post({ ...second, action: "read" });
  assert.equal(messages.messages[0].text, "5 kg rice");
  assert.ok(!JSON.stringify(messages).includes(a.token));
  assert.ok((await post({ ...first, code: "GREEN24", action: "read" })).error);
  const order = { action: "order", packs: [25, 0, 0, 0, 0, 0] };
  assert.equal((await post({ ...first, ...order })).members[0].packs[0], 25);
  assert.ok((await post({ ...second, ...order })).error);
  await post({ ...second, action: "pack", packed: true });
  for (const profile of [first, second])
    assert.match((await post({ ...profile, ...order })).error, /packed/);
});
