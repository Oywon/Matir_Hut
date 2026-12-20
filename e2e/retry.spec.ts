import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test('a lost sale response creates one transaction and one confirmed lot', async ({page, request}) => {
  const password = randomUUID()
  async function register(role: string, phone: string) {
    const r = await request.post('/api/v1/auth/register', { data: { name: role, role, phone, password } })
    expect(r.status()).toBe(201)
    return r.json()
  }
  const farmer = await register('farmer', '+8801700000401')
  const buyer = await register('buyer', '+8801700000402')
  await page.goto('/login')
  await page.locator('[name=phone]').fill(farmer.user.phone)
  await page.locator('[name=password]').fill(password)
  await page.locator('.button-full').click()

  const attempts: string[] = []
  await page.route('**/api/v1/sales', async route => {
    attempts.push(route.request().headers()['idempotency-key'])
    const response = await route.fetch()
    expect(response.status()).toBe(201)
    // Simulate a gateway losing the first response after the database commit.
    if (attempts.length === 1) return route.fulfill({status: 503, json: {
      message_key: 'errors.unavailable', detail: 'PRIVATE_PROVIDER_MESSAGE',
    }})
    return route.fulfill({response})
  })
  await page.locator('[name=buyer_id]').selectOption(buyer.user.id)
  await page.locator('[name=quantity_kg]').fill('24')
  await page.locator('[name=price_per_kg]').fill('42')
  await page.locator('.compact-form button').click()
  await expect(page.locator('.notice-banner')).toContainText('সেবাটি')
  await expect(page.locator('body')).not.toContainText('PRIVATE_PROVIDER_MESSAGE')
  await expect(page.locator('[name=quantity_kg]')).toHaveValue('24')
  await page.locator('.compact-form button').click()
  await expect(page.locator('.transaction-card tbody tr')).toHaveCount(1)
  expect(attempts).toHaveLength(2)
  expect(attempts[0]).toBeTruthy()
  expect(attempts[1]).toBe(attempts[0])

  const headers = {Authorization: 'Bearer ' + buyer.access_token}
  const sales = await (await request.get('/api/v1/transactions', {headers})).json()
  expect(sales).toHaveLength(1)
  const confirm = {headers: {...headers, 'Idempotency-Key': randomUUID()}, data: {confirm:true}}
  for (let n=0; n<2; n++) {
    const r = await request.post('/api/v1/lots/' + sales[0].id + '/confirm', confirm)
    expect(r.status()).toBe(200)
  }
  const lots = await (await request.get('/api/v1/inventory/lots', {headers})).json()
  expect(lots).toHaveLength(1)
  expect(lots[0].transaction_id).toBe(sales[0].id)
})
