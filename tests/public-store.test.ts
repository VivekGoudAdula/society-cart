import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { Db } from 'mongodb'
import { qrMatrix } from '../frontend/src/qr'
import {
  createRateLimiter,
  isValidSlug,
  publicStoreApi,
  sanitizePublicCatalogue,
  slugifyStore,
} from '../backend/public-store'
import { initialShop } from '../frontend/src/catalog'

test('qrMatrix produces valid finder-patterned square matrices for store URLs', () => {
  const m = qrMatrix('https://societycart-bimtech.vercel.app/#/s/sharma-kirana')
  const n = m.length
  assert.ok(n >= 29 && (n - 17) % 4 === 0)
  // Top-left 7x7 finder outer ring + center
  for (let i = 0; i < 7; i++) {
    assert.equal(m[0][i], true)
    assert.equal(m[6][i], true)
    assert.equal(m[i][0], true)
    assert.equal(m[i][6], true)
  }
  assert.equal(m[3][3], true)
  // Dark module at (size - 8, 8)
  assert.equal(m[n - 8][8], true)
})

test('slugifyStore, isValidSlug, sanitizePublicCatalogue, and rate limiter enforce safety', () => {
  assert.equal(slugifyStore("Sharma's Kirana & Store!"), 'sharma-s-kirana-store')
  assert.equal(slugifyStore('api'), 'api-shop')
  assert.ok(isValidSlug('sharma-kirana'))
  assert.ok(!isValidSlug('api'))
  assert.ok(!isValidSlug('A'))

  const shop = initialShop()
  shop.products[0].costPrice = 420
  shop.products[1].active = false
  const pub = sanitizePublicCatalogue(shop.products)
  assert.equal(pub.length, 5)
  assert.equal((pub[0] as Record<string, unknown>).costPrice, undefined)
  assert.equal((pub[0] as Record<string, unknown>).stock, undefined)
  assert.equal((pub[0] as Record<string, unknown>).steps, undefined)

  const allow = createRateLimiter(2, 60000)
  assert.equal(allow('1.2.3.4', 1000), true)
  assert.equal(allow('1.2.3.4', 2000), true)
  assert.equal(allow('1.2.3.4', 3000), false)
  assert.equal(allow('5.6.7.8', 3000), true)
})

test('publicStoreApi parses orders, blocks costPrice, and recalculates retail total server-side', async (t) => {
  const shop = initialShop()
  shop.products[0].costPrice = 390
  const inserted: Record<string, unknown>[] = []
  const mockDb = {
    collection(name: string) {
      if (name === 'merchantSettings') {
        return {
          async findOne(q: { slug?: string }) {
            return q.slug === 'ramesh-kirana' ? { _id: 'merch-1', slug: 'ramesh-kirana' } : null
          },
        }
      }
      if (name === 'societies') {
        return {
          async findOne() {
            return {
              room: {
                storeOwner: 'merch-1',
                store: 'Ramesh Kirana',
                shop,
                members: [{ name: 'Vikram', flat: '101', packs: [1] }],
                round: { id: 1, title: 'Weekly', deadline: Date.now() + 99999, pickup: 'Gate', status: 'Open', collected: [] },
                history: [],
                messages: [],
                version: 1,
                packed: false,
                name: 'Ramesh Kirana',
              },
            }
          },
        }
      }
      return {
        async insertOne(doc: Record<string, unknown>) {
          inserted.push(doc)
          return { acknowledged: true }
        },
      }
    },
  } as unknown as Db

  const server = createServer((req, res) => publicStoreApi(req, res, mockDb))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  t.after(() => server.close())
  const addr = server.address()
  assert.ok(addr && typeof addr === 'object')
  const post = async (data: object) =>
    fetch('http://127.0.0.1:' + addr.port, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })

  const storeRes = await (await post({ action: 'store', slug: 'ramesh-kirana' })).json()
  assert.equal(storeRes.store, 'Ramesh Kirana')
  assert.ok(!JSON.stringify(storeRes).includes('Vikram'))
  assert.ok(!JSON.stringify(storeRes).includes('390'))

  const extRes = await (await post({ action: 'extract', slug: 'ramesh-kirana', text: '5 kg basmati rice aur 2 kg quinoa' })).json()
  assert.equal(extRes.items.length, 2)
  assert.equal(extRes.items[0].kind, 'matched')
  assert.equal(extRes.items[1].kind, 'requested')

  // Client tries tampering unitPrice to 1 -> server enforces catalogue retail Rs 500
  const submitRes = await post({
    action: 'submit',
    slug: 'ramesh-kirana',
    name: 'Kiran',
    phone: '9876543210',
    flat: 'B-204',
    items: [{ ...extRes.items[0], unitPrice: 1, lineTotal: 1 }, extRes.items[1]],
  })
  assert.equal(submitRes.status, 201)
  const submitJson = await submitRes.json()
  assert.equal(submitJson.estimatedTotal, 500)
  assert.equal(submitJson.status, 'New')
  assert.equal(inserted.length, 1)
})
