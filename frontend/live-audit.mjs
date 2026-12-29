import {chromium} from 'playwright-core'
import {mkdir} from 'node:fs/promises'
const accounts=JSON.parse(process.env.SC_AUDIT_ACCOUNTS)
const origin='https://societycart-bimtech.vercel.app'
const dir='../pilot-output/live-audit-current'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({channel:'msedge',headless:true})
const log=(status,step)=>console.log(status,step)
try {
  for(const [role,email] of Object.entries(accounts)){
    if(process.env.SC_AUDIT_ROLE && role!==process.env.SC_AUDIT_ROLE)continue
    const context=await browser.newContext()
    const page=await context.newPage()
    page.setDefaultTimeout(15000)
    page.on('pageerror',()=>log('FAIL',role+' uncaught error'))
    try{
      await page.goto(origin+'/#auth')
      await page.locator('[name=email]').fill(email)
      await page.locator('[name=password]').fill('invalid-audit-password')
      await page.getByRole('button',{name:'Sign in',exact:true}).last().click()
      await page.getByRole('alert').waitFor()
      log('PASS',role+' wrong password')
      await page.locator('[name=password]').fill(email)
      await page.getByRole('button',{name:'Sign in',exact:true}).last().click()
      const nav=page.locator('.simple-nav')
      await nav.waitFor()
      const expected=role.startsWith('resident')?'resident':role
      log(page.url().includes('#app/'+expected)?'PASS':'FAIL',role+' login')
      await page.reload()
      await nav.waitFor()
      log('PASS',role+' refresh')
      await page.goto(origin+'/#app/'+(expected==='merchant'?'coordinator':'merchant'))
      await page.waitForFunction(role=>location.hash==='#app/'+role,expected)
      await page.locator('.'+expected+'-workspace').waitFor()
      log('PASS',role+' role guard')
      if(expected!=='merchant'){
        for(const action of ['list','daybook','insights','reorder']){
          const response=await context.request.post(origin+'/api/ledger',{headers:{Origin:origin},data:{action}})
          log([401,403].includes(response.status())?'PASS':'FAIL',role+' protected '+action)
        }
      }
      if(role==='resident1'){
        await nav.getByRole('button',{name:'Chat',exact:true}).click()
        for(const message of ['2 packs of basmati rice, total 10 kg','2 kg atta aur 1 litre doodh','good morning']){
          const field=page.getByRole('textbox',{name:'Group message'})
          await field.fill(message)
          await page.getByRole('button',{name:'Send to group'}).click()
          await page.getByText(message,{exact:true}).first().waitFor()
          log('PASS','resident chat submitted '+message)
        }
      }
      if(role==='merchant'){
        const response=await context.request.post(origin+'/api/ledger',{headers:{Origin:origin},data:{action:'insights'}})
        log(response.ok()?'PASS':'FAIL','merchant insights API')
      }
      const buttons=nav.locator('button')
      for(let i=0;i<await buttons.count();i++){
        const label=await buttons.nth(i).innerText()
        try{
          await buttons.nth(i).click()
          for(const width of [1440,390]){
            await page.setViewportSize({width,height:900})
            const bad=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)
            log(bad?'FAIL':'PASS',role+' '+label+' '+width)
            await page.screenshot({path:dir+'/'+role+'-'+i+'-'+width+'.png'})
          }
        }catch{log('FAIL',role+' '+label);await page.screenshot({path:dir+'/'+role+'-failure-'+i+'.png'})}
      }
      await page.getByRole('button',{name:'Sign out'}).click()
      await page.goto(origin+'/#app/'+expected)
      await page.locator('[name=email]').waitFor()
      log('PASS',role+' logged-out guard')
    }catch(error){log('BLOCKED',role+' '+error.name+' at '+new URL(page.url()).hash);await page.screenshot({path:dir+'/'+role+'-failure.png'})}
    finally{await context.close()}
  }
}finally{await browser.close()}
