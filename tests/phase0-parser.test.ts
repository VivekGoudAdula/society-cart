import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extract } from '../backend/grocery.ts'

test('parser merges a restated total into the same product', async () => {
  const result = await extract('2 packs of basmati rice, total 10 kg', '')
  assert.equal(result.items.length, 1)
  assert.equal(result.items[0].itemName, undefined)
  assert.equal(result.items[0].packs, 2)
  assert.equal(result.items[0].requestedQuantity, 10)
  assert.equal(result.items[0].requestedUnit, 'kg')
})

test('parser keeps mixed-unit grocery lines clean', async () => {
  const result = await extract('2 kg atta aur 1 litre doodh', '')
  assert.equal(result.items.length, 2)
  assert.deepEqual(result.items.map((item) => item.product), [1, 3])
})

test('parser rejects ordinary conversation', async () => {
  const result = await extract('good morning', '')
  assert.deepEqual(result.items, [])
})
