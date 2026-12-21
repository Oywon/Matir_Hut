import { expect, test } from '@playwright/test'

test('two demo tabs share confirmations and export a buyer report without API credentials', async ({
  context,
}) => {
  await context.addInitScript(() => localStorage.setItem('swachchhohat_lang', 'en'))
  const requests: string[] = []
  context.on('request', (r) => {
    if (r.url().includes('/api/v1/')) requests.push(r.url())
  })
  async function login(buyer: boolean) {
    const p = await context.newPage()
    await p.goto('/login?method=password')
    await p.getByRole('button', { name: buyer ? 'Demo buyer · 01700000002' : 'Fill demo details' }).click()
    await p.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(p.locator('.book-metrics')).toBeVisible()
    return p
  }
  const farmer = await login(false),
    buyer = await login(true)
  await farmer.getByText('New sale', { exact: true }).click()
  await farmer.getByText('Confirm sale', { exact: true }).click()
  await expect(farmer.getByText('Awaiting buyer')).toBeVisible()
  await buyer.getByText('Confirm purchase', { exact: true }).click()
  await expect(farmer.getByText(/Lot created/)).toBeVisible()
  await buyer.locator('summary').first().click()
  const lot = buyer.locator('details[open]')
  await lot.locator('input[name=kg]').fill('12')
  await lot.locator('input[name=rate]').fill('55')
  await lot.getByText('Record resale', { exact: true }).click()
  await expect(buyer.getByText('Resale recorded.')).toBeVisible()
  await expect(buyer.locator('.book-metrics')).toContainText('441')
  await buyer.getByLabel('Period', { exact: true }).selectOption('year')
  const download = buyer.waitForEvent('download')
  await buyer.getByText('CSV', { exact: true }).click()
  expect((await download).suggestedFilename()).toMatch(/buyer-\d{4}\.csv$/)
  expect(requests).toEqual([])
})
