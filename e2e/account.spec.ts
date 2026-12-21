import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'

test('consumer changes profile, reloads, cancels erasure and signs out everywhere', async ({page, context}) => {
  const errors: string[] = []
  page.on('response', r => { if (r.status()>=400) errors.push(new URL(r.url()).pathname) })
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  const password = randomUUID()
  const handle = 'river-green-' + test.info().repeatEachIndex
  await page.goto('/register')
  await page.locator('.site-tools button').click()
  await page.locator('[name=name]').fill('Reader')
  await page.locator('[name=phone]').fill(randomUUID()+'@example.test')
  await page.locator('[name=role]').selectOption('consumer')
  await page.locator('[name=password]').fill(password)
  await page.locator('.button-full').click()
  await expect(page.locator('[name=handle]')).toBeVisible()
  await page.locator('[name=handle]').fill(handle)
  await page.locator('[name=show_district]').check()
  await page.locator('.account-panel .button-primary').click()
  await expect(page.locator('.account-panel [role=status]')).toHaveText('Changes saved.')
  expect(await page.evaluate(() => sessionStorage.getItem('access_token'))).toBeNull()
  const before = (await context.cookies()).find(c => c.name === 'mh_refresh')
  expect(before?.httpOnly).toBe(true)
  await page.reload()
  await expect(page.locator('[name=handle]')).toHaveValue(handle)
  await expect(page.locator('[name=show_district]')).toBeChecked()
  expect((await context.cookies()).find(c => c.name === 'mh_refresh')?.value).not.toBe(before?.value)
  await page.locator('summary').first().click()
  await page.locator('.danger input').fill(password)
  await page.locator('.danger button').click()
  await expect(page.locator('.danger')).toContainText('Scheduled for')
  await page.locator('.danger button').click()
  await expect(page.locator('.danger input')).toBeAttached()
  for (const lang of ['en','bn']) {
    if (lang === 'bn') await page.locator('.site-tools button').click()
    const issues = (await new AxeBuilder({page}).analyze()).violations.filter(v => ['serious','critical'].includes(v.impact || ''))
    expect(issues.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  }
  await page.locator('.site-tools button').click()
  await page.getByText('Sign out everywhere').click()
  await expect(page).toHaveURL('/')
  expect((await context.cookies()).find(c => c.name === 'mh_refresh')).toBeUndefined()
  expect(errors).toEqual([])
})
