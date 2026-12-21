import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// The mocked API must be intercepted by Playwright. Real service worker coverage lives in release.spec.
test.use({serviceWorkers:'block'})

for (const pageName of ['/', '/market', '/login', '/register', 'farmer', 'buyer', 'moderator', 'admin', 'authority']) {
  test('brand, language and accessibility ' + pageName, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', event => { if (event.type() === 'error') errors.push(event.text()) })
    const requests: string[] = []
    const attempts: string[] = []
    await page.route('**/api/v1/**', route => {
      const {pathname, search} = new URL(route.request().url())
      const key = pathname.slice('/api/v1'.length)
      requests.push(key + decodeURIComponent(search))
      if (key === '/sales') {
        attempts.push(route.request().headers()['idempotency-key'])
        return route.fulfill({status: 201, json: {id: 'sale'}})
      }
      const fixture: Record<string, unknown> = {
        '/config': {brand: { name_bn: 'পরীক্ষা হাট', name_en: 'Test Market' }, demo_mode: true},
        '/users/me': { name: 'Pilot', role: pageName },
        '/buyers': [{ id: '1', name:'Test buyer' }],
        '/moderation/radar': { flags: [] },
        '/prices/fair-range': {minimum:'32',maximum:'37',simulated:true,market_observations:[],production_cost_per_kg:'30'},
        '/public/market-summary': {groups:[], suppressed: true},
      }
      return route.fulfill({json: fixture[key] ?? []})
    })
    await page.goto(pageName.startsWith('/') ? pageName : '/app')
    await expect(page).toHaveTitle(/Test Market/)
    await expect(page.locator('h1')).toBeVisible()
    await expect(page.locator('.site-tools strong')).toBeVisible()
    await expect(page.locator('.brand').first()).toContainText('পরীক্ষা হাট')
    if (pageName === '/login') await page.locator('[name=phone]').fill('01712345678')
    if (pageName === '/market') await page.locator('.location-select select').selectOption('Boalmari')
    for (const locale of ['bn', 'en']) {
      if (locale === 'en') await page.locator('.site-tools button').click()
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      if (pageName === '/login') await expect(page.locator('[name=phone]')).toHaveValue('01712345678')
      if (pageName === '/market') await expect(page.locator('.location-select select')).toHaveValue('Boalmari')
      const results = await new AxeBuilder({page}).analyze()
      const issues = results.violations.filter(v => ['serious','critical'].includes(v.impact || ''))
        .map(v => [v.id, ...v.nodes.map(n => n.target.join(' '))])
      expect.soft(issues, locale).toEqual([])
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    }
    if (pageName === 'authority') expect(requests).not.toContain('/moderation/radar')
    if (pageName === '/market') expect(requests.some(p => p.includes('upazila=Boalmari'))).toBeTruthy()
    if (pageName === 'farmer') {
      await page.locator('[name=buyer_id]').selectOption('1')
      await page.locator('[name=quantity_kg]').fill('24')
      await page.locator('[name=price_per_kg]').fill('42')
      await page.locator('.compact-form button').click()
      await expect(page.locator('.notice-banner')).toContainText('Sale recorded')
      expect(attempts).toHaveLength(1)
      expect(attempts[0]).toMatch(/^[a-f0-9-]{36}$/)
    }
    expect(errors).toEqual([])
  })
}
