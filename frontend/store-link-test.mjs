import {chromium} from 'playwright-core'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {testMongo} from '../backend/test-mongo.mjs'
import assert from 'node:assert/strict'
const origin='http://127.0.0.1:17921',password='secure sample password 123'
let mongo,server,browser
try{
  mongo=await testMongo()
  server=spawn(process.execPath,['../backend/dist/server.mjs'],{env:{...process.env,PORT:'17921',SC_ORIGIN:origin,MONGODB_URI:mongo.getUri(),MONGODB_DB:'store_link_test'},stdio:['ignore','pipe','inherit']})
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Server failed')})])
  browser=await chromium.launch({channel:'msedge',headless:true})
  const merchant=await browser.newPage(), coordinator=await browser.newPage(), resident=await browser.newPage(), stranger=await browser.newPage(), coordinator2=await browser.newPage(), resident2=await browser.newPage()
  for(const page of [merchant,coordinator,resident,stranger,coordinator2,resident2])page.setDefaultTimeout(25000)
  async function register(page,name,email,role,fields){
    await page.goto(origin+'/#auth')
    await page.getByRole('button',{name:'Sign up',exact:true}).click()
    await page.locator('[name=name]').fill(name)
    await page.locator('[name=email]').fill(email)
    await page.locator('[name=password]').fill(password)
    await page.getByLabel(role,{exact:true}).check()
    for(const [key,value] of Object.entries(fields))await page.locator('[name='+key+']').fill(value)
    await page.getByRole('button',{name:'Create my account'}).click()
  }
  async function session(page){
    const res=await page.request.post(origin+'/api/auth/session',{headers:{Origin:origin},data:{}})
    return res.json()
  }
  async function call(page,action,code,body={}){
    const res=await page.request.post(origin+'/api/room',{headers:{Origin:origin},data:{action,code,roundId:1,...body}})
    return {status:res.status(),body:await res.json()}
  }
  await register(merchant,'Ravi','store@example.test','Kirana Merchant',{store:'Market',address:'Green road'})
  await merchant.locator('.merchant-workspace').waitFor()
  await merchant.getByRole('button',{name:'Incoming rounds'}).click()
  const storeCode=(await session(merchant)).profiles[0].code
  await register(coordinator,'Anya','coord@example.test','Society Coordinator',{society:'Garden',address:'Green road',store:'Market'})
  await coordinator.locator('.coordinator-workspace').waitFor()
  const societyCode=(await session(coordinator)).profiles[0].code
  await coordinator.getByRole('button',{name:'Members',exact:true}).click()
  await coordinator.locator('[name=storeCode]').fill(storeCode)
  await coordinator.getByRole('button',{name:'Link store'}).click()
  await coordinator.getByText('Linked store').waitFor()
  await register(coordinator2,'Nina','coord2@example.test','Society Coordinator',{society:'Orchard',address:'Lake road',store:'Market'})
  await coordinator2.locator('.coordinator-workspace').waitFor()
  const society2=(await session(coordinator2)).profiles[0].code
  await coordinator2.getByRole('button',{name:'Members',exact:true}).click()
  await coordinator2.locator('[name=storeCode]').fill(storeCode)
  await coordinator2.getByRole('button',{name:'Link store'}).click()
  await coordinator2.getByText('Linked store').waitFor()
  await merchant.getByRole('button',{name:/Garden.*View round/}).waitFor({timeout:15000})
  await merchant.getByRole('button',{name:/Garden.*View round/}).click()
  await merchant.getByRole('button',{name:'Incoming rounds'}).click()
  await merchant.getByRole('heading',{name:/Garden.*Weekly essentials/}).waitFor()
  await register(resident,'Pari','resident@example.test','Resident',{code:societyCode,flat:'B2'})
  await resident.getByText('Waiting for approval').waitFor()
  await coordinator.getByRole('button',{name:'Approve'}).click()
  await resident.locator('.resident-workspace').waitFor()
  await register(resident2,'Lee','resident2@example.test','Resident',{code:society2,flat:'B3'})
  await resident2.getByText('Waiting for approval').waitFor()
  await coordinator2.getByRole('button',{name:'Approve'}).click()
  await resident2.locator('.resident-workspace').waitFor()
  const a=await call(resident,'read',societyCode)
  const b=await call(resident2,'read',society2)
  const race=await Promise.all([
    call(resident,'order',societyCode,{packs:a.body.shop.products.map((_,i)=>i===0?30:0),revision:a.body.shop.revision}),
    call(resident2,'order',society2,{packs:b.body.shop.products.map((_,i)=>i===0?20:0),revision:b.body.shop.revision}),
  ])
  assert.equal(race.filter(r=>r.status===200).length,1,JSON.stringify(race))
  for(const [page,code] of [[resident,societyCode],[resident2,society2]]){
    const current=await call(page,'read',code)
    assert.equal((await call(page,'order',code,{packs:current.body.shop.products.map(()=>0),revision:current.body.shop.revision})).status,200)
  }
  let room=await call(resident,'read',societyCode)
  assert.equal(room.status,200)
  const packs=room.body.shop.products.map((_,i)=>i===0?2:0)
  assert.equal((await call(resident,'order',societyCode,{packs,revision:room.body.shop.revision})).status,200)
  let other=await call(resident2,'read',society2)
  assert.equal(other.body.otherReserved[0],2)
  const excess=other.body.shop.products.map((_,i)=>i===0?41:0)
  assert.equal((await call(resident2,'order',society2,{packs:excess,revision:other.body.shop.revision})).status,400)
  const second=other.body.shop.products.map((_,i)=>i===0?3:0)
  assert.equal((await call(resident2,'order',society2,{packs:second,revision:other.body.shop.revision})).status,200)
  room=await call(resident,'read',societyCode)
  assert.equal(room.body.otherReserved[0],3)
  other=await call(merchant,'read',storeCode)
  assert.equal(other.body.otherReserved[0],5)
  assert.equal((await call(merchant,'stock',storeCode,{index:0,revision:other.body.shop.revision,change:-38,reason:'test adjustment'})).status,400)
  assert.equal((await call(merchant,'stock',storeCode,{index:0,revision:other.body.shop.revision,change:5,reason:'restock'})).status,200)
  assert.equal((await call(resident,'read',societyCode)).body.shop.products[0].stock,47)
  assert.equal((await call(resident2,'read',society2)).body.shop.products[0].stock,47)
  await merchant.getByText('1 flats · 2 packs',{exact:false}).waitFor({timeout:15000})
  assert.equal((await call(coordinator,'closeRound',societyCode)).status,200)
  await merchant.getByRole('button',{name:'Fulfilment'}).click()
  await merchant.getByText('2 × Basmati Rice').waitFor()
  await merchant.getByRole('button',{name:'Mark round delivered'}).click()
  await merchant.getByText(/Delivered to coordinator/).waitFor()
  room=await call(coordinator,'read',societyCode)
  assert.equal(room.body.round.status,'Packed')
  other=await call(resident2,'read',society2)
  assert.equal(other.body.shop.products[0].stock,45)
  assert.equal(other.body.otherReserved[0],0)
  const attempt=other.body.shop.products.map((_,i)=>i===0?46:0)
  assert.equal((await call(resident2,'order',society2,{packs:attempt,revision:other.body.shop.revision})).status,400)
  assert.equal((await call(coordinator2,'closeRound',society2)).status,200)
  assert.equal((await call(merchant,'pack',society2,{packed:true})).status,200)
  other=await call(merchant,'read',storeCode)
  assert.equal(other.body.shop.products[0].stock,42)
  assert.equal(other.body.otherReserved[0],0)
  const added={name:'Test pulses',category:'Staples',pack:1,unit:'kg',retail:100,stock:12,threshold:3,active:true,steps:[],words:'test pulses'}
  const saved=await call(merchant,'product',storeCode,{index:other.body.shop.products.length,revision:other.body.shop.revision,product:added})
  assert.equal(saved.status,200,JSON.stringify(saved.body))
  assert.ok((await call(resident2,'read',society2)).body.shop.products.some(p=>p.name==='Test pulses'))
  await register(stranger,'Una','other@example.test','Kirana Merchant',{store:'Other',address:'Road'})
  await stranger.locator('.merchant-workspace').waitFor()
  const denied=await call(stranger,'read',societyCode)
  assert.equal(denied.status,403)
  console.log('PASS two societies, shared reservations, oversell prevention, packing, shared stock and catalogue, unrelated merchant denial')
}finally{
  await browser?.close()
  if(server?.exitCode===null && !server.signalCode){const done=once(server,'exit');server.kill();await done}
  await mongo?.stop()
}
