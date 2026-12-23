import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import room from '../api/room.mjs'
import auth from '../api/auth/[action].mjs'
import { extname } from 'node:path'

// Exercise the hosted static output and Vercel handlers against a second Node process.
export async function web(port) {
  const files = new Map()
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.woff2': 'font/woff2',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
  }
  for (const prefix of ['', 'assets/'])
    for (const name of readdirSync('dist/' + prefix)) {
      if (mime[extname(name)]) files.set('/' + prefix + name, readFileSync('dist/' + prefix + name))
    }
  assert.match(files.get('/index.html').toString(), /society-accounts/)
  const server = createServer(async (req, res) => {
    if (req.url.startsWith('/api/')) {
      let body = ''
      req.setEncoding('utf8')
      for await (const part of req) body += part
      req.body = JSON.parse(body)
      return (req.url === '/api/room' ? room : auth)(req, res)
    }
    const path = req.url === '/' ? '/index.html' : req.url
    if (!files.has(path)) return res.writeHead(404).end()
    res.setHeader('Content-Type', mime[extname(path)])
    res.end(files.get(path))
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  return server
}

export async function inspect(page, name) {
  for (const width of [390, 1366]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.evaluate(async () => {
      await document.fonts.ready
      window.scrollTo({ top: 0, behavior: 'instant' })
    })
    await page.waitForTimeout(450)
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.ok(over <= 1, name + ' overflow ' + over + 'px at ' + width)
    await page.screenshot({ path: '../pilot-output/' + name + '-' + width + '.png' })
  }
  console.log(name + ' layout passed at 390 and 1366 pixels')
}

export async function rehearse(buyer, owner, call) {
  await buyer.getByText('Switch society', { exact: true }).click()
  await buyer.locator('.practice-entry').click()
  await buyer.locator('.tier-strip').waitFor()
  const session = await buyer.request.post('http://127.0.0.1:17861/api/auth/session', {
    headers: { Origin: 'http://127.0.0.1:17861' },
    data: {},
  })
  const { code } = (await session.json()).profiles.find((p) => p.label.includes('Maple Grove'))
  await call(owner, 'join', { code, name: 'Other', flat: 'D1' }, 400)
  await call(buyer, 'checkout', { code }, 400)
  await buyer.getByLabel('Grocery message').fill('5 kg rice, 2 kg atta, 1 L milk')
  await buyer.getByLabel('Match grocery list').click()
  await buyer.locator('button.resolve').filter({hasText:'Basmati Rice'}).click()
  await buyer.getByText('Add to bag', { exact: true }).click()
  await buyer.locator('.tier-strip.unlocked').waitFor()
  await inspect(buyer, 'price-preview')
  await buyer.getByText('Confirm order', { exact: true }).click()
  await buyer.locator('.receipt').waitFor()
  const result = await call(buyer, 'closeRound', { code })
  assert.equal(result.round.orders.length, 10)
  const { rates, orders, catalog } = result.round
  const total = (packs) => packs.reduce((v, n, i) => v + n * rates[i], 0)
  assert.deepEqual(rates.slice(0,2),[470,56])
  assert.equal(total(orders.find((o) => o.flat === 'A-110').packs), 646)
  assert.equal(orders.reduce((sum,o)=>sum+total(o.packs),0),5380)
  assert.equal(
    orders.reduce(
      (s, o) => s + o.packs.reduce((a, n, i) => a + n * (catalog[i].retail - rates[i]), 0),
      0,
    ),
    344,
  )
  assert.equal((await call(buyer, 'pack', { code, packed: true })).round.status, 'Packed')
  assert.equal((await call(buyer, 'read')).round.status, 'Completed')
  console.log('Private demo confirmed 10 flats, INR 646 personal bill and INR 344 society savings')
}
