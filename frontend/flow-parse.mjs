import {chromium} from 'playwright-core'
const origin='https://societycart-bimtech.vercel.app'
const email=process.env.SC_TEST_EMAIL
const password=process.env.SC_TEST_PASSWORD
const browser=await chromium.launch({channel:'msedge',headless:true})
const page=await browser.newPage()
let room,stage='login'
page.on('request',request=>{
  if(new URL(request.url()).pathname==='/api/room'){
    const body=request.postDataJSON()
    if(body?.code && body?.token)room={code:body.code,token:body.token}
  }
})
try{
  await page.goto(origin+'/#auth')
  await page.getByRole('textbox',{name:'Email or phone'}).count().then(async count=>{
    if(count)await page.getByRole('textbox',{name:'Email or phone'}).fill(email)
    else await page.locator('[name=email]').fill(email)
  })
  await page.locator('[name=password]').fill(password)
  await page.getByRole('button',{name:'Sign in',exact:true}).last().click()
  stage='chat'
  await page.getByRole('button',{name:'Chat',exact:true}).click()
  await page.waitForLoadState('networkidle')
  stage='extract'
  if(!room)throw Error('Room context unavailable')
  for(const [text,expected] of [
    ['2 packs of basmati rice, total 10 kg',1],
    ['2 kg atta aur 1 litre doodh',2],
    ['good morning',0]
  ]){
    const result=await page.request.post(origin+'/api/room',{headers:{Origin:origin},data:{...room,action:'extract',text}})
    if(!result.ok()){
      const body=await result.json().catch(()=>({}))
      const closed=result.status()===400 && /round is closed/i.test(String(body.error))
      console.log(closed?'BLOCKED':'FAIL','extract',closed?'round closed':'HTTP '+result.status())
      process.exitCode=1
      break
    }
    const {items}=await result.json()
    const valid=items.length===expected && (expected!==1 ||
      (items[0].requestedQuantity===10 && items[0].requestedUnit==='kg' && items[0].product>=0))
    console.log(valid?'PASS':'FAIL','parse',text)
    if(!valid){await page.screenshot({path:'../pilot-output/parse-failure.png'});process.exitCode=1;break}
  }
}catch(error){console.log('BLOCKED parse',stage,error.name, /^(Room context unavailable|Extraction request failed \d+)$/.test(error.message)?error.message:'browser action failed');await page.screenshot({path:'../pilot-output/parse-failure.png'});process.exitCode=1}
finally{await browser.close()}
