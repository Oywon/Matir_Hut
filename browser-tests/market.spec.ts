import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'

type Account = { token: string; refresh: string; id: string }
const password = process.env.DEMO_PASSWORD ?? ''
const accounts: Record<string, Account> = {}
let sale: string
let lot: string
let publicCode: string

async function signIn(request: APIRequestContext, phone: string): Promise<Account> {
  const response = await request.post('/api/v1/auth/login', { data: { phone, password } })
  expect(response.ok()).toBeTruthy()
  const data = await response.json()
  return { token: data.access_token, refresh: data.refresh_token, id: data.user.id }
}

test.beforeAll(async ({ request }) => {
  const status = await request.get('/api/v1/demo/status')
  const { enabled, accounts: phones } = await status.json()
  expect(enabled).toBeTruthy()
  for (const [role, phone] of Object.entries(phones)) accounts[role] = await signIn(request, String(phone))
  const create = await request.post('/api/v1/transactions', {
    headers: { Authorization: `Bearer ${accounts.farmer.token}` },
    data: { buyer_id: accounts.buyer.id, crop: 'onion', quantity_kg: 120, price_per_kg: 42, district: 'Faridpur',
      upazila: 'Faridpur Sadar', sale_date: new Date().toISOString().slice(0, 10) },
  })
  expect(create.ok()).toBeTruthy()
  sale = (await create.json()).id
  const buyer = { Authorization: `Bearer ${accounts.buyer.token}` }
  const confirm = await request.post(`/api/v1/transactions/${sale}/confirm`, { headers: buyer, data: { confirm: true } })
  expect(confirm.ok()).toBeTruthy()
  const inventory = await request.get('/api/v1/inventory/lots', { headers: buyer })
  lot = (await inventory.json()).find((entry: { transaction_id: string }) => entry.transaction_id === sale).id
  const shared = await request.post(`/api/v1/lots/${lot}/passport/share`, { headers: buyer })
  expect(shared.ok()).toBeTruthy()
  publicCode = (await shared.json()).public_code
})

async function checkRoutes(page: Page, routes: string[], account?: Account) {
  await page.addInitScript((session) => {
    localStorage.setItem('swachchhohat_lang', 'en')
    if (session) {
      sessionStorage.setItem('access_token', session.token)
      sessionStorage.setItem('refresh_token', session.refresh)
    }
  }, account)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (entry) => { if (entry.type() === 'error') errors.push(entry.text()) })
  for (const path of routes) {
    errors.length = 0
    await page.goto(path)
    await expect(page.locator('main')).toBeVisible()
    if (path !== '/app') await expect(page).toHaveURL(new RegExp(`${path}$`))
    await expect(page.getByRole('note').first()).toBeVisible()
    if (path === '/simulation') await expect(page.getByRole('slider')).toHaveCount(5)
    if (path.includes('/passport')) await expect(page.getByText('Hash verified').first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    expect.soft(axe.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })), path).toEqual([])
    expect.soft(errors, path).toEqual([])
  }
}

test('public workflows fit and remain accessible at 375px', async ({ page }) => {
  test.setTimeout(120_000)
  await checkRoutes(page, ['/', '/market', '/demo', '/login', '/register', '/onboarding',
    '/public', '/docs', '/simulation', `/passport/${publicCode}`])
})

test('farmer routes stay usable at 375px', async ({ page }) => {
  test.setTimeout(120_000)
  await checkRoutes(page, ['/app', '/farmer/price', '/farmer/sale', '/farmer/bulk', '/farmer/lots',
    `/farmer/lots/${sale}`, `/transactions/${sale}/passport`], accounts.farmer)
})

test('buyer and review routes stay usable at 375px', async ({ browser }) => {
  test.setTimeout(120_000)
  for (const [role, routes] of [
    ['buyer', ['/buyer/pending', '/buyer/lots', `/buyer/lots/${lot}/declare-stock`,
      `/buyer/lots/${lot}/release`, '/buyer/appeals', `/lots/${lot}/passport`]],
    ['moderator', ['/moderator']], ['authority', ['/authority']], ['admin', ['/admin']],
  ] as const) {
    const context = await browser.newContext({ viewport: { width: 375, height: 800 }, reducedMotion: 'reduce',
      baseURL: 'http://127.0.0.1:5181' })
    const page = await context.newPage()
    await checkRoutes(page, [...routes], accounts[role])
    await context.close()
  }
})

test('guided demo uses real role sessions and rule-based prices', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('swachchhohat_lang', 'en'))
  await page.goto('/demo/live')
  await page.getByLabel('Seeded demo account password').fill(password)
  await page.getByRole('button', { name: 'Open step' }).click()
  await expect(page).toHaveURL(/\/market$/)
  await expect(page.getByRole('heading', { name: 'How was this calculated?' })).toBeVisible()
  await page.getByLabel('Offered price (BDT/kg)').fill('5')
  await page.getByRole('button', { name: 'Compare offer' }).click()
  await expect(page.getByRole('status').getByText(/BDT per ton below/)).toBeVisible()
  await page.getByRole('link', { name: 'Next step' }).click()
  await page.getByRole('button', { name: 'Open step' }).click()
  await expect(page).toHaveURL(/\/farmer\/sale$/)
  await page.getByRole('link', { name: 'Next step' }).click()
  await page.getByLabel('Seeded demo account password').fill(password)
  await page.getByRole('button', { name: 'Open step' }).click()
  await expect(page).toHaveURL(/\/buyer\/pending$/)
  await expect(page.getByRole('complementary', { name: 'Why this matters' })).toBeVisible()
})
