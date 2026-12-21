import {expect,test,type Page} from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import {randomUUID} from 'node:crypto'

async function register(page:Page,role:string){
  await page.goto('/register')
  await page.locator('.site-tools button').click()
  await page.locator('[name=name]').fill('Fixture grower')
  await page.locator('[name=phone]').fill(randomUUID()+'@example.test')
  await page.locator('[name=password]').fill(randomUUID())
  await page.locator('[name=role]').selectOption(role)
  await page.locator('.button-full').click()
  await expect(page.locator('.dash-user')).toBeVisible()
}
async function accessible(page:Page) {
  const scan=await new AxeBuilder({page}).analyze()
  expect(scan.violations.filter(v=>['serious','critical'].includes(v.impact||'')).map(v=>[v.id,v.nodes.map(n=>n.target)])).toEqual([])
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
}

test('community submission stays private until review',async({page,browser})=>{
  await register(page,'consumer')
  await page.locator('.community-link').click()
  await page.getByText('Write a post').click()
  await page.locator('.composer [name=title]').fill('Rainy days')
  await page.locator('.composer [name=body]').fill('Dry the onions in a sheltered spot.')
  await accessible(page)
  await page.locator('.composer .button-primary').click()
  await expect(page.locator('.review-state')).toContainText('In review')
  await accessible(page)
  const guest=await browser.newPage()
  await guest.goto('/community')
  await expect(guest.locator('.empty-community')).toBeVisible()
  await expect(guest.getByText('Rainy days')).toHaveCount(0)
  await guest.close()
})

test('voice values require review and final click, offline sale syncs exactly once',async({page,request,context})=>{
  const r=await request.post('/api/v1/auth/register',{data:{name:'Demo Buyer',role:'buyer',identity:randomUUID()+'@example.test',password:randomUUID()}})
  const buyer=await r.json()
  await register(page,'farmer')
  let sales=0
  page.on('request', r=>{if(r.url().endsWith('/sales')&&r.method()==='POST')sales++})
  await page.locator('.voice-trigger').click()
  await page.locator('dialog form input').fill('বিক্রি লিখো ৩ টন ২৮ টাকা')
  await page.getByText('Preview',{exact:true}).click()
  const sale=page.locator('.voice-sale')
  await sale.getByText('Next').click()
  await expect(sale.locator('input').first()).toHaveValue('3000')
  await expect(sale.getByText('Next')).toBeDisabled()
  await sale.locator('select').last().selectOption('kg')
  await sale.getByText('Next').click()
  await sale.locator('select').selectOption(buyer.user.id)
  await sale.getByText('Next').click()
  expect(sales).toBe(0)
  await accessible(page)
  await context.setOffline(true)
  await expect(page.locator('.connection')).toContainText('Offline')
  await sale.getByText('Confirm and record sale').click()
  await expect(page.locator('.connection')).toContainText('Saved on this device')
  expect(sales).toBe(0)
  await context.setOffline(false)
  await expect(page.locator('.transaction-card tbody tr')).toHaveCount(1)
  expect(sales).toBe(1)
})

test('installed shell reads public prices offline and excludes account endpoints',async({page,context})=>{
  await page.goto('/')
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
  await page.goto('/market')
  await expect(page.locator('.price-range')).toBeVisible()
  const keys=await page.evaluate(async()=> (await Promise.all((await caches.keys()).map(async n=>(await (await caches.open(n)).keys()).map(r=>r.url)))).flat())
  expect(keys.filter(k=>k.includes('/api/')&&!k.includes('/prices/')&&!k.includes('/public/'))).toEqual([])
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('.price-range')).toBeVisible()
  await expect(page.locator('.price-feature')).toContainText('ডিভাইসে সংরক্ষণ')
  await context.setOffline(false)
})

test('process and policy links open readable bilingual pages', async({page})=>{
  await page.goto('/process')
  await expect(page.locator('.info-page li')).toHaveCount(4)
  await accessible(page)
  await page.locator('.site-tools button').click()
  for (const name of ['Privacy','Terms','Posting rules','Reporting and appeals']) {
    await page.locator('.info-links').getByText(name).click()
    await expect(page.locator('.info-page h1')).toHaveText(name)
    await accessible(page)
  }
})

test('first direct price visit is available offline after installation',async({page,context})=>{
  await page.goto('/market')
  await expect(page.locator('.price-range')).toBeVisible()
  await page.waitForFunction(async()=>{
    if(!navigator.serviceWorker.controller)return false
    const cache=await caches.open('mh-prices-v1')
    return (await cache.keys()).some(r=>r.url.includes('/prices/fair-range'))
  })
  await expect(page.getByText('নতুন সংস্করণ চালু করুন')).toHaveCount(0)
  await context.setOffline(true)
  await page.goto('/')
  await expect(page.locator('.price-feature')).toContainText('ডিভাইসে সংরক্ষণ')
  await context.setOffline(false)
})
