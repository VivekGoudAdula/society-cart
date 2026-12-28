import {chromium} from 'playwright-core'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {testMongo} from '../backend/test-mongo.mjs'
const origin='http://127.0.0.1:17911', password='correct horse staple 987'
let mongo,server,browser
try {
  mongo=await testMongo()
  server=spawn(process.execPath,['../backend/dist/server.mjs'],{env:{...process.env,PORT:'17911',SC_ORIGIN:origin,MONGODB_URI:mongo.getUri(),MONGODB_DB:'auth_flow_test'},stdio:['ignore','pipe','inherit']})
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Server startup failed')})])
  const clip=process.env.SC_TEST_MIC_WAV
  browser=await chromium.launch({channel:'msedge',headless:true,args:clip?['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture='+clip]:[]})
  const context=await browser.newContext({viewport:{width:390,height:844}})
  const page=await context.newPage()
  page.setDefaultTimeout(20000)
  await page.goto(origin+'/#app/merchant')
  await page.getByRole('button',{name:'Sign up',exact:true}).click()
  async function register(name,email,role,fields){
    await page.locator('[name=name]').fill(name)
    await page.locator('[name=email]').fill(email)
    await page.locator('[name=password]').fill(password)
    await page.getByLabel(role,{exact:true}).check()
    for(const [key,value] of Object.entries(fields))await page.locator('[name='+key+']').fill(value)
    await page.getByRole('button',{name:'Create my account'}).click()
  }
  await register('Anya','coord@example.test','Society Coordinator',{society:'Garden',address:'Green road',store:'Market'})
  await page.locator('.coordinator-workspace').waitFor()
  assert.equal(new URL(page.url()).hash,'#app/coordinator')
  await page.getByRole('button',{name:'Members',exact:true}).click()
  const code=(await page.locator('.coordinator-workspace p strong').innerText()).trim()
  await page.getByRole('button',{name:'Sign out'}).click()
  await page.getByRole('button',{name:'Sign up',exact:true}).click()
  await register('Ravi','merchant@example.test','Kirana Merchant',{store:'Market',address:'Green road'})
  await page.locator('.merchant-workspace').waitFor()
  assert.equal(new URL(page.url()).hash,'#app/merchant')
  await page.getByRole('button',{name:'Catalogue',exact:true}).click()
  await page.getByRole('button',{name:'Add item',exact:true}).click()
  await page.getByLabel('Describe item').fill('sugar 40 rupees per kg, stock 25 kg')
  await page.getByRole('button',{name:'Fill item details'}).click()
  assert.equal(await page.getByLabel('Item',{exact:true}).inputValue(),'sugar')
  assert.equal(await page.getByLabel('Stock (packs)',{exact:true}).inputValue(),'25')
  console.log('PASS typed catalogue description')
  if(clip){
    await context.grantPermissions(['microphone'],{origin})
    await page.getByLabel('Item',{exact:true}).fill('')
    await page.getByLabel('Stock (packs)',{exact:true}).fill('0')
    await page.getByRole('button',{name:'Dictate'}).click()
    await page.getByRole('button',{name:/Stop · 5 s/}).click()
    await page.waitForFunction(()=>/sugar/i.test(document.querySelector('input[placeholder^="Sugar 40"]').value)
      && document.querySelector('input[placeholder^="Sugar 40"]').value!=='sugar 40 rupees per kg, stock 25 kg',null,{timeout:30000})
    console.log('PASS recorded WAV transcribed through merchant form')
    assert.equal((await page.getByLabel('Item',{exact:true}).inputValue()).toLowerCase(),'sugar')
    assert.equal(await page.getByLabel('Stock (packs)',{exact:true}).inputValue(),'25')
  }
  await page.getByRole('button',{name:'Sign out'}).click()
  await page.getByRole('button',{name:'Sign up',exact:true}).click()
  await register('Pari','resident@example.test','Resident',{code,flat:'B2'})
  await page.getByText('Waiting for approval').waitFor()
  await page.getByRole('button',{name:'Sign out'}).click()
  async function login(email){
    await page.locator('[name=email]').fill(email)
    await page.locator('[name=password]').fill(password)
    await page.getByRole('button',{name:'Sign in',exact:true}).last().click()
  }
  await login('coord@example.test')
  await page.locator('.coordinator-workspace').waitFor()
  await page.getByRole('button',{name:'Members',exact:true}).click()
  await page.getByRole('button',{name:'Approve'}).click()
  await page.getByRole('button',{name:'Sign out'}).click()
  for(const [email,role,wrong] of [['resident@example.test','resident','merchant'],['coord@example.test','coordinator','resident'],['merchant@example.test','merchant','coordinator']]){
    await login(email)
    await page.locator('.'+(role==='merchant'?'merchant':role)+'-workspace').waitFor()
    assert.equal(new URL(page.url()).hash,'#app/'+role)
    await page.goto(origin+'/#app/'+wrong)
    await page.waitForURL(origin+'/#app/'+role)
    await page.reload()
    await page.locator('.'+(role==='merchant'?'merchant':role)+'-workspace').waitFor()
    assert.equal(new URL(page.url()).hash,'#app/'+role)
    console.log('PASS signup, sign in, route guard, refresh',role)
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      const bounds = await page.evaluate(() => ({
        header: document.querySelector('.studio header').getBoundingClientRect().bottom,
        greeting: document.querySelector('.studio-title h2').getBoundingClientRect().top,
        overflow: document.documentElement.scrollWidth - innerWidth,
      }))
      assert.ok(bounds.greeting >= bounds.header && bounds.overflow <= 1, JSON.stringify({role,width,bounds}))
    }
    await page.getByRole('button',{name:'Sign out'}).click()
  }
  await page.locator('[name=email]').fill('resident@example.test')
  await page.locator('[name=password]').fill('wrong password 12345')
  await page.getByRole('button',{name:'Sign in',exact:true}).last().click()
  await page.getByRole('alert').getByText('Incorrect email or password.').waitFor()
  await page.getByRole('button',{name:'Sign up',exact:true}).click()
  await register('Duplicate','coord@example.test','Kirana Merchant',{store:'Market',address:'Road'})
  await page.getByRole('alert').waitFor()
  console.log('PASS wrong password, duplicate account, logged-out guard')
} finally {
  await browser?.close()
  if(server?.exitCode===null && !server.signalCode){const done=once(server,'exit');server.kill();await done}
  await mongo?.stop()
}
