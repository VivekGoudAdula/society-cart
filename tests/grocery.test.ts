import { test } from "node:test";
import assert from "node:assert/strict";
import { extract } from "../backend/grocery";
import { combine } from "../frontend/src/grocery";
test("local lists work in four languages without sending data", async () => {
  for (const [message, expected] of [
    [
      "Please add 5 kg basmati rice, 2 kg atta and 1 L milk",
      [1, 2, 0, 1, 0, 0],
    ],
    ["मुझे दो किलो आटा और एक लीटर दूध चाहिए", [0, 2, 0, 1, 0, 0]],
    ["నాకు రెండు లీటర్లు పాలు మరియు ఒక కిలో టమాటాలు కావాలి", [0, 0, 0, 2, 1, 0]],
    ["2 packet atta aur 1 L doodh chahiye", [0, 2, 0, 1, 0, 0]],
  ] as const) {
    const r = await extract(message, "");
    assert.equal(r.mode, "local");
    assert.deepEqual(combine(r.items), expected);
  }
});
test("ambiguous, missing, fractional and unavailable items block additions", async () => {
  const r = await extract("1 kg dal, milk, 500g atta, butter, 2 kg rice", "");
  assert.deepEqual(
    r.items.map((m) => m.issue),
    ["choose", "missing", "size", "unknown", "size"],
  );
  assert.equal(combine(r.items), null);
});
test("model matches must still pass catalogue and unit checks", async () => {
  const items = [
    { source: "1 kg dal", amount: 1, product: 5, unit: "kg", status: "match" },
    {
      source: "1000ml milk",
      amount: 1000,
      product: 3,
      unit: "ml",
      status: "match",
    },
  ];
  const mock = async () =>
    Response.json({
      choices: [{ message: { content: JSON.stringify({ items }) } }],
    });
  const r = await extract("1 kg dal and 1000ml milk", "dummy", mock);
  assert.equal(r.mode, "groq");
  assert.equal(r.items[0].issue, "choose");
  assert.equal(r.items[1].packs, 1);
  assert.equal((await extract("2 kg atta", "dummy", mock)).mode, "unavailable");
  items[0].product = 500;
  assert.equal(
    (await extract("1 kg dal and 1000ml milk", "dummy", mock)).mode,
    "unavailable",
  );
});
test("fallback is explicit when rate limited and combines repeated items", async () => {
  const r = await extract(
    "1 L milk, 2 L milk",
    "dummy",
    async () => new Response(null, { status: 429 }),
  );
  assert.equal(r.mode, "unavailable");
  assert.equal(combine(r.items)?.[3], 3);
});
