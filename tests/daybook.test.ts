import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractDaybookEntries, parseDaybookLocal, syncAutoDaybookEntries } from '../backend/daybook'
import { last7DaysSeries, summarizeDaybook, type DaybookEntry } from '../frontend/src/daybookModel'
import { initialShop } from '../frontend/src/catalog'
import type { Db } from 'mongodb'

test('parseDaybookLocal and extractDaybookEntries reject zero/negative amounts and classify EN/HI', async () => {
  const parsed = parseDaybookLocal('tea 40, electricity bill 1200, cash sales 5400, upi bikri 1800, stock purchase 3000, zero 0, bad -50')
  assert.deepEqual(
    parsed.map((p) => ({ type: p.type, amount: p.amount })),
    [
      { type: 'expense', amount: 40 },
      { type: 'expense', amount: 1200 },
      { type: 'sale_cash', amount: 5400 },
      { type: 'sale_upi', amount: 1800 },
      { type: 'purchase', amount: 3000 },
    ],
  )

  const groqRes = await extractDaybookEntries('chai 40, galla 5000', 'fake-key', async () =>
    Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              entries: [
                { type: 'expense', amount: 40, category: 'Tea', note: 'Chai' },
                { type: 'sale_cash', amount: 5000, category: 'Sales', note: 'Galla' },
                { type: 'expense', amount: 0, category: 'Invalid', note: 'Zero' },
                { type: 'sale_cash', amount: -200, category: 'Invalid', note: 'Neg' },
              ],
            }),
          },
        },
      ],
    }),
  )
  assert.equal(groqRes.mode, 'groq')
  assert.equal(groqRes.entries.length, 2)
  assert.equal(groqRes.entries[0].amount, 40)
  assert.equal(groqRes.entries[1].amount, 5000)
})

test('summarizeDaybook and last7DaysSeries handle corrections immutably without overwriting history', () => {
  const entries: DaybookEntry[] = [
    { id: 'e1', type: 'sale_cash', amount: 5000, source: 'manual', date: '2026-12-28', created_at: 1000 },
    { id: 'e2', type: 'sale_upi', amount: 1200, source: 'manual', date: '2026-12-28', created_at: 1100 },
    { id: 'e3', type: 'expense', amount: 500, source: 'voice', date: '2026-12-28', created_at: 1200 },
    // Correction supersedes e3 without deleting it
    { id: 'e4', type: 'expense', amount: 250, source: 'manual', date: '2026-12-28', created_at: 1300, corrects_entry_id: 'e3' },
  ]
  const sum = summarizeDaybook(entries, '2026-12-28')
  assert.equal(sum.rows.length, 4)
  assert.equal(sum.cashIn, 5000)
  assert.equal(sum.upiIn, 1200)
  assert.equal(sum.expenses, 250)
  assert.equal(sum.net, 5950)

  const chart = last7DaysSeries(entries, '2026-12-28')
  assert.equal(chart.length, 7)
  assert.equal(chart[6].date, '2026-12-28')
  assert.equal(chart[6].net, 5950)
  assert.equal(chart[0].net, 0)
})

test('syncAutoDaybookEntries inserts delivered round revenue and Khata payments once without double counting', async () => {
  const now = Date.UTC(2026, 11, 28, 10, 0, 0)
  const shop = initialShop()
  const docs = new Map<string, Record<string, unknown>>()
  const mockDb = {
    collection(name: string) {
      if (name === 'societies') {
        return {
          find() {
            return {
              toArray: async () => [
                {
                  _id: 'SOC1',
                  room: {
                    storeOwner: 'merch-1',
                    storeCode: 'STORE1',
                    name: 'Palm Grove',
                    shop,
                    history: [],
                    round: {
                      id: 1,
                      title: 'Weekly',
                      status: 'Packed',
                      closedAt: now,
                      catalog: shop.products,
                      rates: shop.products.map((p) => p.retail),
                      orders: [
                        { flat: '101', packs: [1, 0, 0, 0, 0, 0] }, // ₹500
                        { flat: '102', packs: [1, 0, 0, 0, 0, 0] }, // ₹500 (moved to Khata credit)
                      ],
                      payments: { '101': 'Paid' },
                    },
                  },
                },
              ],
            }
          },
        }
      }
      if (name === 'khataCustomers') {
        return {
          find() {
            return {
              toArray: async () => [
                {
                  _id: 'cust-1',
                  name: 'Rani',
                  store_id: 'merch-1',
                  entries: [
                    { id: 'round:SOC1:1:102', type: 'credit', amount: 500, source: 'round', note: '', created_at: now },
                    { id: 'pay-1', type: 'payment', amount: 500, source: 'manual', note: 'Cash', created_at: now + 1000 },
                  ],
                },
              ],
            }
          },
        }
      }
      return {
        async updateOne(filter: { store_id: string; id: string }, update: { $setOnInsert: Record<string, unknown> }) {
          const key = filter.store_id + '::' + filter.id
          if (!docs.has(key)) docs.set(key, update.$setOnInsert)
          return { acknowledged: true }
        },
      }
    },
  } as unknown as Db

  await syncAutoDaybookEntries(mockDb, 'merch-1')
  await syncAutoDaybookEntries(mockDb, 'merch-1') // Repeating must not duplicate!
  assert.equal(docs.size, 2)
  const roundDoc = docs.get('merch-1::auto:round:SOC1:1') as DaybookEntry
  const khataDoc = docs.get('merch-1::auto:khata:cust-1:pay-1') as DaybookEntry
  assert.equal(roundDoc.amount, 500) // ₹1000 gross - ₹500 moved to Khata credit = ₹500
  assert.equal(roundDoc.source, 'round')
  assert.equal(khataDoc.amount, 500)
  assert.equal(khataDoc.source, 'khata')
})
