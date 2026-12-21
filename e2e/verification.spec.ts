import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'

for (const channel of ['phone','email']) test(`signed loopback delivery, ${channel} verification, recovery and sign-out`, async ({page, request}) => {
  const phone = channel==='email'?'otp@example.test':'০১৭১২৩৪৫৬৭৮'
  const password = randomUUID()
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', event => { if (event.type() === 'error') errors.push(event.text()) })
  async function code(purpose: string) {
    const result = await request.get(process.env.TEST_INBOX + '/' + (channel==='email'?'email-':'') + purpose)
    expect(result.ok()).toBe(true)
    await page.locator('[name=code]').fill(await result.text())
  }
  await page.goto('/register')
  await page.locator('.site-tools button').click()
  await page.locator('[name=name]').fill('Test grower')
  await page.locator('[name=phone]').fill(phone)
  await page.locator('[name=password]').fill(password)
  await page.locator('.button-full').click()
  await expect(page.locator('[name=code]')).toBeVisible()
  await code('phone_verification')
  await page.locator('.form-stack .button-primary').click()
  await expect(page).toHaveURL('/login')
  await page.getByText('Forgot password?').click()
  await page.locator('[name=phone]').fill(phone)
  const delivered = page.waitForResponse(r => r.url().endsWith('/password-reset/request'))
  await page.getByText('Request code').click()
  expect((await delivered).status()).toBe(202)
  await code('password_reset')
  const changed = randomUUID()
  await page.locator('[name=new_password]').fill(changed)
  await page.locator('.form-stack .button-primary').click()
  await expect(page.locator('[name=password]')).toBeVisible()
  await page.locator('[name=phone]').fill(phone)
  await page.locator('[name=password]').fill(changed)
  await page.locator('.button-full').click()
  await expect(page.locator('.dash-user')).toBeVisible()
  await page.reload()
  await page.locator('.dash-user button').click()
  await expect(page).toHaveURL('/')
  expect(errors).toEqual([])
})
