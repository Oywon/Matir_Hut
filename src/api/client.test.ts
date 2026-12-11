import { describe, expect, it } from 'vitest'
import { apiClient } from './useApi'
import { errorHandlers } from '../mocks/handlers'
import { server } from '../mocks/server'

describe('apiClient with MSW handlers', () => {
  it('fetches fair price range and public summary from mocked endpoints', async () => {
    const price = await apiClient.getFairPrice({
      district: 'Faridpur',
      upazila: 'Faridpur Sadar',
      crop: 'onion',
    })
    expect(price.minimum).toBe('41.80')
    expect(price.maximum).toBe('46.20')
    expect(price.simulated).toBe(true)

    const summary = await apiClient.getPublicSummary('Faridpur', 'onion')
    expect(summary.privacy_threshold).toBe(5)
    expect(summary.groups).toHaveLength(1)
  })

  it('surfaces HTTP errors cleanly through ApiError', async () => {
    server.use(errorHandlers.fairPriceServerError)
    await expect(
      apiClient.getFairPrice({ district: 'Faridpur', upazila: 'Faridpur Sadar' }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 503,
      message: 'Database is unavailable',
    })
  })

  it('fetches the public onion trend with its simulation label', async () => {
    const trend = await apiClient.getPriceSeries()
    expect(trend.simulated).toBe(true)
    expect(trend.points.at(-1)).toEqual({ date: '2026-04-14', price_per_kg: '58.00' })
  })
})
