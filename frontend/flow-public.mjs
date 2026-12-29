import {chromium} from 'playwright-core'
import {spawnSync} from 'node:child_process'
const origin='https://societycart-bimtech.vercel.app'
const browser=await chromium.launch({channel:'msedge',headless:true})
const merchant=await browser.newContext()
const page=await merchant.newPage()
page.setDefaultTimeout(60000)
let stage='merchant QR'
try {
  await page.goto(origin+'/#auth')
  await page.locator('[name=email]').fill(process.env.SC_TEST_EMAIL)
  await page.locator('[name=password]').fill(process.env.SC_TEST_PASSWORD)
  await page.getByRole('button',{name:'Sign in',exact:true}).last().click()
  const nav=page.getByRole('navigation',{name:'Store owner pages'})
  await nav.getByRole('button',{name:'Today',exact:true}).click()
  const qr=page.getByRole('img',{name:/ QR$/})
  const png=await qr.screenshot()
  const result=spawnSync('python',['-c','import sys,cv2,numpy as np; im=cv2.imdecode(np.frombuffer(sys.stdin.buffer.read(),np.uint8),1); print(cv2.QRCodeDetector().detectAndDecode(im)[0])'],{input:png,encoding:'utf8',timeout:20000})
  const url=result.stdout?.trim()
  if(!url?.startsWith(origin+'/#/s/'))throw Error('Invalid decoded production URL')
  await page.getByText(url,{exact:true}).waitFor()
  console.log('PASS QR matches displayed production URL')
  if(process.env.SC_VERIFY_ORDER_ONLY!=='1'){
  stage='public form'
  const guest=await browser.newContext()
  const pub=await guest.newPage()
  pub.setDefaultTimeout(60000)
  await pub.goto(url)
  await pub.getByLabel('Grocery list').fill('1 kg sugar')
  await pub.getByRole('button',{name:'Check items'}).click()
  await pub.getByLabel('Name',{exact:true}).fill('TEST public order')
  await pub.getByLabel('Phone number',{exact:true}).fill('9000000000')
  await pub.getByRole('button',{name:'Place order'}).click()
  await pub.getByRole('button',{name:'Place another order'}).waitFor()
  console.log('PASS public order receipt')
  await guest.close()
  }
  stage='merchant store orders'
  await page.getByText('TEST public order',{exact:false}).waitFor({timeout:5000}).catch(()=>{})
  await nav.getByRole('button',{name:'Incoming rounds',exact:true}).click()
  await page.getByText('TEST public order',{exact:false}).first().waitFor()
  console.log('PASS merchant sees public order')
} catch {
  console.log('FAIL',stage)
  if(stage!=='merchant QR')await page.screenshot({path:'../pilot-output/public-flow-failure.png'})
  process.exitCode=1
} finally {await browser.close()}
