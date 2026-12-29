import {chromium} from 'playwright-core'
const origin='https://societycart-bimtech.vercel.app'
const browser=await chromium.launch({channel:'msedge',headless:true})
const page=await browser.newPage()
page.setDefaultTimeout(60000)
let step='sign in'
try {
  await page.goto(origin+'/#auth')
  await page.locator('[name=email]').fill(process.env.SC_TEST_EMAIL)
  await page.locator('[name=password]').fill(process.env.SC_TEST_PASSWORD)
  await page.getByRole('button',{name:'Sign in',exact:true}).last().click()
  await page.getByRole('navigation',{name:'Store owner pages'}).waitFor()
  const nav=page.getByRole('navigation',{name:'Store owner pages'})
  for(const label of ['Today','Reorder','Insights','Khata','Daybook']) {
    if(process.env.SC_MERCHANT_STEP && label!==process.env.SC_MERCHANT_STEP) continue
    step=label
    await nav.getByRole('button',{name:label,exact:true}).click()
    await page.waitForLoadState('networkidle')
    if(label==='Khata') {
      await page.getByPlaceholder('Ramesh ne 300 diye').fill('Ramesh ke naam 500 udhaar likho')
      await page.getByRole('button',{name:'Understand entry'}).click()
      const amount=page.getByLabel('Amount in rupees')
      await page.waitForFunction(()=>document.querySelector('input[type=number]')?.value==='500' || !!document.querySelector('[role=alert]'),null,{timeout:45000})
      if(await amount.inputValue()!=='500') throw Error('amount not extracted')
      if(!await page.getByRole('button',{name:/Ramesh TEST flow/}).count()){
        await page.getByText('Add customer',{exact:true}).first().click()
        await page.getByLabel('Customer name',{exact:true}).fill('Ramesh TEST flow')
        await page.getByRole('button',{name:'Add customer',exact:true}).click()
      }
      await page.getByRole('button',{name:/Ramesh TEST flow/}).first().click()
      await page.getByRole('button',{name:'Review entry'}).click()
      await page.getByRole('button',{name:'Confirm',exact:true}).waitFor()
      await page.getByRole('button',{name:'Cancel',exact:true}).click()
    }
    if(label==='Daybook') {
      await page.getByPlaceholder('tea 40, electricity bill 1200, cash sales 5400').fill('tea 40, electricity bill 1200, cash sales 5400')
      await page.getByRole('button',{name:'Understand entries'}).click()
      await page.getByRole('button',{name:'Confirm all'}).waitFor({timeout:45000})
      if(await page.locator('.daybook-draft-row').count()!==3) throw Error('Daybook entry count differs')
      await page.getByRole('button',{name:'Cancel',exact:true}).click()
    }
    console.log('PASS',label)
  }
} catch(error) {
  console.log('FAIL',step,error.name, ['amount not extracted','QR did not decode to production store URL'].includes(error.message)?error.message:'control or response unavailable')
  if(step!=='sign in') await page.screenshot({path:'../pilot-output/merchant-'+step.replace(/[^a-z0-9]/gi,'-')+'-failure.png'})
  process.exitCode=1
} finally {await browser.close()}
