import { describe, expect, it } from 'vitest'
import { ApiError } from './client'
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

  it('explicitly rejects unavailable backend endpoints without inventing paths', async () => {
    await expect(apiClient.getPriceSeries()).rejects.toBeInstanceOf(ApiError)
    await expect(apiClient.getPriceSeries()).rejects.toMatchObject({
      status: 501,
      isUnavailableEndpoint: true,
    })
  })
})
