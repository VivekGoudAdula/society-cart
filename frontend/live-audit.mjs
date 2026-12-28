import {chromium} from 'playwright-core'
import {readFile,mkdir} from 'node:fs/promises'
const origin='https://societycart-bimtech.vercel.app'
const docs=await readFile(new URL('../README.md',import.meta.url),'utf8')
const output=new URL('../pilot-output/live-audit/',import.meta.url)
await mkdir(output,{recursive:true})
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
  if(process.argv.includes('--public')){
    const page=await browser.newPage()
    page.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),new URL(r.url()).pathname)})
    await page.goto(origin+'/#/s/ramesh-kirana-demo')
    await page.waitForTimeout(3500)
    console.log('PUBLIC', (await page.locator('main').innerText()).slice(0,200))
    for(const action of ['list','daybook','insights','reorder']){
      const res=await page.request.post(origin+'/api/ledger',{headers:{Origin:origin},data:{action}})
      console.log([401,403].includes(res.status())?'PASS':'FAIL','public access denied',action,res.status())
    }
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900})
      await page.screenshot({path:'../pilot-output/live-audit/public-'+width+'.png'})
    }
    await page.goto(origin+'/#join/TESTCODE')
    await page.locator('form input[name=email]').waitFor()
    console.log(await page.locator('[name=code]').inputValue().catch(()=>'')==='TESTCODE'?'PASS invite signup':'FAIL invite opens sign-in')
  }
  for(const role of process.argv.includes('--public')?[]:['merchant','resident','coordinator']){
    const context=await browser.newContext()
    const page=await context.newPage()
    page.setDefaultTimeout(12000)
    page.on('pageerror',()=>console.log('FAIL',role,'uncaught page error'))
    page.on('response',r=>{if(r.status()>=400)console.log('HTTP',role,r.status(),new URL(r.url()).pathname)})
    try{
      const row=docs.split('\n').find(l=>l.includes('`'+role+'@demo.'))
      const [email,password]=[...row.matchAll(/`([^`]+)`/g)].map(m=>m[1])
      await page.goto(origin+'/#auth',{waitUntil:'domcontentloaded'})
      await page.locator('[name=email]').fill(email)
      await page.locator('[name=password]').fill(password)
      await page.locator('form button[type=submit], form button.btn').last().click()
      await page.locator('.simple-nav').waitFor({timeout:45000})
      console.log('PASS',role,'login')
      const buttons=page.locator('.simple-nav button')
      for(let i=0;i<await buttons.count();i++){
        await buttons.nth(i).click()
        for(const width of [1440,390]){
          await page.setViewportSize({width,height:width===390?844:900})
          const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
          console.log(overflow>1?'FAIL':'PASS',role,await buttons.nth(i).innerText(),width,'horizontal overflow',overflow)
          await page.screenshot({path:new URL(role+'-'+i+'-'+width+'.png',output).pathname.replace(/^\/([A-Z]:)/,'$1').replaceAll('%20',' ')})
        }
      }
    }catch(e){console.log('BLOCKED',role,String(e.message).split('\n')[0].replace(/value=.*/,''))
      await page.screenshot({path:'../pilot-output/live-audit/'+role+'-failure.png'})}
    finally{await context.close()}
  }
}finally{await browser.close()}
