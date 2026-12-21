// Run against the disposable server started with tools/local_app.py.
import { randomUUID } from 'node:crypto'
import { chromium, expect } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4187'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  const page = await browser.newPage({ baseURL, viewport: { width: 375, height: 812 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', res => { if (!res.ok() && res.status() >= 400) errors.push(res.url()) })
  const username = page.locator('[name=username]')
  const password = page.locator('[name=password]')
  const submit = page.locator('.form-stack .button-full')
  const dashboard = page.locator('.dash-user')
  async function enter() {
    const result = page.waitForResponse(r => r.url().endsWith('/auth/showcase'))
    await submit.click()
    const response = await result
    expect(response.status()).toBe(200)
    await expect(dashboard).toBeVisible()
    return (await response.json()).user
  }
  async function logout() {
    await dashboard.locator('button').click()
    await expect(page).toHaveURL('/')
  }
  await page.goto('/login')
  await expect(username).toHaveValue('123456')
  await expect(password).toHaveValue('123456')
  await expect(page.locator('input[name=code]')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  expect((await enter()).role).toBe('farmer')
  await page.reload()
  await expect(dashboard).toBeVisible()
  await logout()
  await page.goto('/register')
  await page.locator('.site-tools button').click()
  const name = 'demo-' + randomUUID().slice(0, 8)
  await username.fill(name)
  await page.locator('[name=role]').selectOption('buyer')
  const buyer = await enter()
  expect(buyer.role).toBe('buyer')
  await logout()
  await page.goto('/login')
  await username.fill(name.toUpperCase())
  await password.fill('wrong')
  await submit.click()
  await expect(page.getByRole('alert')).toContainText('123456')
  await password.fill('123456')
  expect((await enter()).id).toBe(buyer.id)
  await logout()
  await page.goto('/login')
  await page.getByText('Use phone or email').click()
  await expect(page.locator('input[name=phone]')).toBeVisible()
  await expect(password).toHaveValue('')
  expect(errors).toEqual([])

  const headers = { Origin: baseURL, 'X-Requested-With': 'matirhat' }
  const data = { username: 'sample', password: '123456' }
  const post = (body, h = headers) => page.request.post('/api/v1/auth/showcase', { headers: h, data: body })
  expect((await post({ ...data, password: 'wrong' })).status()).toBe(401)
  expect((await post({ ...data, role: 'admin' })).status()).toBe(422)
  expect((await post(data, {})).status()).toBe(403)
  console.log('Showcase sign-in, refresh, logout, buyer registration, return and validation passed.')
} finally {
  await browser.close()
}
