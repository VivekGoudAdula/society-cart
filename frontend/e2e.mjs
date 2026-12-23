import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { testMongo } from '../backend/test-mongo.mjs'
import assert from 'node:assert/strict'
import { web, inspect, rehearse } from './pilot.mjs'
const split = process.argv.includes('--split')
let frontend

const mongo = await testMongo()
const port = 17861
const origin = 'http://127.0.0.1:' + port
const password = 'sample test phrase only'
const errors = []
let server, browser
async function start() {
  server = spawn(process.execPath, ['../backend/dist/server.mjs'], {
    env: {
      ...process.env,
      PORT: String(split ? 17862 : port),
      SC_API_ONLY: split ? '1' : '0',
      MONGODB_URI: mongo.getUri(),
      MONGODB_DB: 'society_pilot',
      SC_ORIGIN: origin,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Server stopped before listening')
    }),
  ])
}
async function stop() {
  if (server?.exitCode === null && !server.signalCode) {
    const done = once(server, 'exit')
    server.kill()
    await done
  }
}
async function register(name, flat, code = '') {
  const page = await browser.newPage()
  page.setDefaultTimeout(45000)
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.error(err.message)
  })
  await page.goto(origin + (code ? '/#join/' + code : '/#app/resident'))
  await page.getByText('Create account', { exact: true }).click()
  const fill = (field, value) => page.locator('input[name="' + field + '"]').fill(value)
  await fill('email', name + '@example.test')
  await fill('password', password)
  await page.locator('form button').click()
  if (!code) {
    await page.getByLabel('Create a new group').click()
    await fill('society', 'Palm Grove')
    await fill('store', 'Local Foods')
  }
  await fill('name', name)
  await fill('flat', flat)
  await page.locator('form button').click()
  await page.locator('.studio').waitFor()
  return page
}
let code
async function call(page, action, body = {}, status = 200) {
  const res = await page.request.post(origin + '/api/room', {
    headers: { Origin: origin },
    data: { action, code, roundId: 1, ...body },
  })
  const result = await res.json()
  assert.equal(res.status(), status, action + ' ' + (result.error || ''))
  return result
}
try {
  if (split) {
    process.env.SC_API_ORIGIN = 'http://127.0.0.1:17862'
    frontend = await web(port)
  }
  await start()
  browser = await chromium.launch({ channel: process.env.SC_BROWSER || 'msedge', headless: true })
  const owner = await register('Anya', 'A1')
  await owner.getByText('Invite', { exact: true }).click()
  code = await owner.locator('.dialog-body h3').innerText()
  await owner.keyboard.press('Escape')
  const shop = await register('Ravi', 'B2', code)
  const buyer = await register('Pari', 'C3', code)
  const admin = await call(owner, 'read')
  await call(buyer, 'assignMerchant', { flat: 'C3', token: admin.token }, 403)
  await call(buyer, 'stock', {}, 403)
  await call(shop, 'closeRound', {}, 403)
  assert.equal(
    (
      await owner.request.post(origin + '/api/room', {
        headers: { Origin: 'https://invalid.example' },
        data: { action: 'read', code },
      })
    ).status(),
    403,
  )
  await owner.locator('.tabs a[href="#app/coordinator"]').click()
  await owner.locator('.merchant-access select').selectOption('B2')
  await shop.locator('.tabs a[href="#app/merchant"]').click()
  await shop.getByText('Merchant studio', { exact: true }).first().waitFor()
  console.log('Registration, invites and role boundaries passed')
  if (split) {
    await inspect(owner, 'coordinator')
    await inspect(shop, 'merchant')
    await inspect(buyer, 'resident')
    await buyer
      .getByText(/Group chat/)
      .first()
      .click()
    await buyer
      .getByRole('textbox', { name: 'Group message', exact: true })
      .fill('Can I collect at the gate?')
    await buyer.getByLabel('Send to group').click()
    await buyer.getByText('Can I collect at the gate?', { exact: true }).waitFor()
    assert.equal((await call(owner, 'read')).messages.at(-1).flat, 'C3')
    await buyer.locator('.resident-nav button').first().click()
  }
  await buyer.locator('button[aria-label^="Add "]').first().click()
  await buyer.getByText('Confirm order', { exact: true }).click()
  await buyer.locator('.receipt').waitFor()
  const packs = admin.shop.products.map((_, i) => (i === 0 ? 2 : 0))
  await call(owner, 'order', { packs, revision: admin.shop.revision })
  const closed = await call(owner, 'closeRound')
  assert.equal(closed.round.orders.length, 2)
  const privateView = await call(buyer, 'read')
  assert.deepEqual(
    privateView.round.orders.map((o) => o.flat),
    ['C3'],
  )
  assert.ok(!JSON.stringify(privateView).includes(admin.token))
  await call(shop, 'pack', { packed: true })
  for (const flat of ['A1', 'C3']) await call(owner, 'collect', { flat, done: true })
  await call(owner, 'finish')
  await call(owner, 'assignMerchant', { flat: '' })
  await call(shop, 'pack', { packed: false }, 403)
  console.log('Ordering, privacy, packing, collection and revocation passed')
  await stop()
  await start()
  assert.equal((await call(buyer, 'read')).round.status, 'Completed')
  const cookie = (await buyer.context().cookies())[0]
  assert.ok(cookie.httpOnly)
  await buyer.getByText('Sign out', { exact: true }).click()
  await buyer.locator('input[name=email]').waitFor()
  await call(buyer, 'read', {}, 401)
  const replay = await fetch(origin + '/api/room', {
    method: 'POST',
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
      Cookie: cookie.name + '=' + cookie.value,
    },
    body: JSON.stringify({ action: 'read', code }),
  })
  assert.equal(replay.status, 401)
  await buyer.locator('input[name=email]').fill('pari@example.test')
  await buyer.locator('input[name=password]').fill(password)
  const login = buyer.waitForResponse((r) => r.url().endsWith('/api/auth/login'))
  await buyer.locator('form button').click()
  assert.equal((await login).status(), 200)
  const current = await buyer.request.post(origin + '/api/auth/session', {
    headers: { Origin: origin },
    data: {},
  })
  const account = await current.json()
  assert.equal(account?.profiles?.[0]?.code, code)
  await buyer
    .locator('.studio')
    .waitFor()
    .catch(async (err) => {
      console.error((await buyer.locator('body').innerText()).slice(0, 300))
      throw err
    })
  assert.equal((await call(buyer, 'read')).flat, 'C3')
  if (split) await rehearse(buyer, owner, call)
  assert.deepEqual(errors, [])
  console.log('Restart persistence, logout, session replay rejection and login passed')
} finally {
  frontend?.close()
  await browser?.close()
  await stop()
  await mongo.stop()
}
