import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { testMongo } from '../backend/test-mongo.mjs'
const port=17901, origin='http://127.0.0.1:'+port
let mongo, server, browser
try {
  mongo=await testMongo()
  server=spawn(process.execPath,['../backend/dist/server.mjs'],{env:{...process.env,PORT:String(port),SC_ORIGIN:origin,MONGODB_URI:mongo.getUri(),MONGODB_DB:'layout_test'},stdio:['ignore','pipe','inherit']})
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Server failed')})])
  browser=await chromium.launch({channel:'msedge',headless:true})
  const context=await browser.newContext()
  const page=await context.newPage()
  page.setDefaultTimeout(20000)
  const call=async (action,data={})=>{
    const response=await context.request.post(origin+'/api/room',{headers:{Origin:origin},data:{action,roundId:1,...data}})
    return {status:response.status(),data:await response.json()}
  }
  const signup=async (email)=>{
    const response=await context.request.post(origin+'/api/auth/register',{headers:{Origin:origin},data:{email,password:'testing password 1234'}})
    assert.equal(response.status(),200)
  }
  await signup('coordinator@example.test')
  const created=await call('create',{name:'Coordinator',flat:'A1',society:'Garden',store:'Market'})
  assert.equal(created.status,200)
  const code=created.data.code
  await page.goto(origin+'/#app/resident')
  await page.locator('.coordinator-workspace').waitFor()
  assert.equal(await page.locator('.resident-workspace').count(),0)
  assert.equal((await call('order',{code,packs:created.data.shop.products.map(()=>0),revision:0})).status,403)
  await context.request.post(origin+'/api/auth/logout',{headers:{Origin:origin},data:{}})
  await signup('resident@example.test')
  const joined=await call('join',{code,name:'Resident',flat:'B2'})
  assert.equal(joined.status,200)
  await context.request.post(origin+'/api/auth/logout',{headers:{Origin:origin},data:{}})
  const login=await context.request.post(origin+'/api/auth/login',{headers:{Origin:origin},data:{email:'coordinator@example.test',password:'testing password 1234'}})
  assert.equal(login.status(),200)
  assert.equal((await call('approveMember',{code,flat:'B2'})).status,200)
  await context.request.post(origin+'/api/auth/logout',{headers:{Origin:origin},data:{}})
  await context.request.post(origin+'/api/auth/login',{headers:{Origin:origin},data:{email:'resident@example.test',password:'testing password 1234'}})
  await page.goto(origin+'/#app/coordinator')
  await page.locator('.resident-workspace').waitFor()
  assert.equal(await page.locator('.coordinator-workspace').count(),0)
  assert.equal((await call('closeRound',{code})).status,403)
  await page.getByRole('button',{name:'Chat',exact:true}).click()
  for(const [width,height] of [[1440,900],[390,844],[320,568]]) {
    await page.setViewportSize({width,height})
    const panel=page.locator('.conversation'), input=page.getByRole('textbox',{name:'Group message',exact:true})
    await page.getByRole('button',{name:'Dashboard',exact:true}).click()
    await page.getByRole('button',{name:'Chat',exact:true}).click()
    const dims=await page.evaluate(()=>{
      const rect=document.querySelector('.conversation').getBoundingClientRect()
      const box=document.querySelector('[aria-label="Group message"]').getBoundingClientRect()
      const log=document.querySelector('.conversation .log')
      return {overflow:document.documentElement.scrollWidth-innerWidth, panel:rect.width, left:rect.left,right:rect.right,inputTop:box.top,inputBottom:box.bottom,viewport:innerHeight,logOverflow:getComputedStyle(log).overflowY}
    })
    assert.ok(dims.overflow<=1,JSON.stringify(dims))
    assert.ok(dims.left>=-1 && dims.right<=width+1,JSON.stringify(dims))
    assert.ok(dims.inputTop>=0 && dims.inputBottom<=height,JSON.stringify(dims))
    assert.ok(['auto','scroll'].includes(dims.logOverflow))
    console.log('PASS chat',width,height,JSON.stringify(dims))
    await input.fill('Hello neighbours')
    await page.getByLabel('Send to group').click()
    await page.getByText('Hello neighbours',{exact:true}).last().waitFor()
    assert.ok(await panel.isVisible())
  }
  await context.request.post(origin+'/api/auth/logout',{headers:{Origin:origin},data:{}})
  await signup('merchant@example.test')
  assert.equal((await call('join',{code,name:'Merchant',flat:'C3'})).status,200)
  await context.request.post(origin+'/api/auth/logout',{headers:{Origin:origin},data:{}})
  await context.request.post(origin+'/api/auth/login',{headers:{Origin:origin},data:{email:'coordinator@example.test',password:'testing password 1234'}})
  assert.equal((await call('approveMember',{code,flat:'C3'})).status,200)
  assert.equal((await call('assignMerchant',{code,flat:'C3'})).status,200)
  await context.request.post(origin+'/api/auth/logout',{headers:{Origin:origin},data:{}})
  await context.request.post(origin+'/api/auth/login',{headers:{Origin:origin},data:{email:'merchant@example.test',password:'testing password 1234'}})
  await page.goto(origin+'/#app/resident')
  await page.locator('.merchant-workspace').waitFor()
  assert.equal(await page.locator('.resident-workspace, .coordinator-workspace').count(),0)
  assert.equal((await call('order',{code,packs:created.data.shop.products.map(()=>0),revision:0})).status,403)
  assert.equal((await call('approveMember',{code,flat:'B2'})).status,403)
  console.log('PASS store owner dashboard isolation and API permissions')
  console.log('PASS coordinator and resident dashboard isolation and API permissions')
} finally {
  await browser?.close()
  if(server?.exitCode===null && !server.signalCode){const done=once(server,'exit');server.kill();await done}
  await mongo?.stop()
}
