import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aggregate,
  empty,
  goods,
  parseMessage,
  price,
  sum,
} from "../frontend/src/round";

test("English, Hindi, Telugu and Hinglish catalogue examples", () => {
  assert.deepEqual(
    parseMessage("5 kg rice, 2 kg atta, 1 L milk"),
    [1, 2, 0, 1, 0, 0],
  );
  assert.deepEqual(parseMessage("1 L doodh, 2 kg dal"), [0, 0, 0, 1, 0, 2]);
  assert.deepEqual(parseMessage("10 किलो चावल, 2 लीटर दूध"), [2, 0, 0, 2, 0, 0]);
  assert.deepEqual(parseMessage("1 లీటర్ పాలు, 1 కిలో టమాటా"), [0, 0, 0, 1, 1, 0]);
});
test("unmatched or invalid items reject the entire message", () => {
  for (const text of [
    "milk",
    "2 kg rice",
    "5 L rice",
    "5 kg rice, one coffee",
    "0 milk",
    "",
  ])
    assert.equal(parseMessage(text), null);
});
test("the 10th, 20th and 30th bags unlock prices for all flats", () => {
  assert.deepEqual(
    [9, 10, 19, 20, 29, 30].map((n) => price(0, n)),
    [500, 470, 470, 440, 440, 420],
  );
  const r = aggregate([6, 0, 0, 0, 0, 0]);
  assert.equal(r.rates[0], 420);
  assert.equal(
    r.savings(r.counts) - aggregate(empty()).savings(aggregate(empty()).counts),
    960,
  );
});
test("flat bills and savings reconcile to group totals", () => {
  const order = [1, 2, 0, 1, 0, 0];
  const r = aggregate(order);
  assert.equal(r.flats.length, 25);
  assert.equal(r.bill(order), 589);
  assert.equal(r.savings(order), 95);
  assert.equal(sum(r.flats.map((f) => r.bill(f.packs))), r.bill(r.counts));
  assert.equal(
    sum(r.flats.map((f) => r.savings(f.packs))),
    r.savings(r.counts),
  );
  assert.equal(
    r.bill(r.counts) + r.savings(r.counts),
    sum(goods.map((g, i) => g.retail * r.counts[i])),
  );
});
