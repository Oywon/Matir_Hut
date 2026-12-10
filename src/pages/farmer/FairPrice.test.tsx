import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { storeAuthTokens } from '../../api/client'
import { API_BASE_URL, ENDPOINTS } from '../../api/endpoints'
import type { PriceRange } from '../../api/types'
import { AuthProvider } from '../../auth/AuthContext'
import { useAuth } from '../../app/useAuth'
import i18n from '../../i18n'
import { MOCK_FAIR_PRICE, MOCK_USERS } from '../../mocks/fixtures'
import { server } from '../../mocks/server'
import { FairPrice } from './FairPrice'

function renderFairPrice(initialEntry = '/farmer/price', cropProp?: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  const ui = (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/farmer/price" element={<FairPrice crop={cropProp} />} />
            <Route path="/login" element={<div>Login page</div>} />
            <Route path="/onboarding" element={<div>Onboarding page</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  )

  const result = render(ui)
  return {
    ...result,
    rerenderWithCrop: (nextCrop: string) =>
      result.rerender(
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <MemoryRouter initialEntries={[initialEntry]}>
              <Routes>
                <Route path="/farmer/price" element={<FairPrice crop={nextCrop} />} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </QueryClientProvider>,
      ),
  }
}

describe('Farmer FairPrice screen', () => {
  beforeEach(async () => {
    vi.stubEnv('VITE_ENABLE_MOCK_AUTH', 'false')
    await i18n.changeLanguage('bn')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('loads successfully and displays price range, breakdown, sources, simulated badge, crop, location, and timestamp in Bangla', async () => {
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    renderFairPrice()

    const range = await screen.findByTestId('fair-price-range')
    expect(range).toHaveTextContent('৳ ৪১.৮০ – ৪৬.২০ / কেজি')
    expect(screen.getByTestId('simulated-badge')).toHaveTextContent('সিমুলেটেড')
    expect(screen.getByTestId('fair-price-crop')).toHaveTextContent('পেঁয়াজ')
    expect(screen.getByTestId('fair-price-location')).toHaveTextContent('Faridpur Sadar')
    expect(screen.getByTestId('fair-price-source')).toHaveTextContent(MOCK_FAIR_PRICE.source_label)
    expect(screen.getByTestId('fair-price-updated')).not.toHaveTextContent('তথ্য পাওয়া যায়নি')

    expect(screen.getByText('কীভাবে হিসাব হলো')).toBeInTheDocument()
    expect(screen.getByText('কানাইপুর হাট (সিমুলেটেড)')).toBeInTheDocument()
    expect(screen.getByText('৳ ৪৪.৫০')).toBeInTheDocument()
    expect(screen.getByText('ফরিদপুর সদর পাইকারি বাজার (সিমুলেটেড)')).toBeInTheDocument()
    expect(screen.getByText('৳ ৪৫.০০')).toBeInTheDocument()
  })

  it('displays API-provided midpoint when present and shows unavailable state when missing (no calculation)', async () => {
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, () =>
        HttpResponse.json({
          ...MOCK_FAIR_PRICE,
          minimum: '40.00',
          maximum: '50.00',
          midpoint: '44.75',
        }),
      ),
    )
    const first = renderFairPrice()
    expect(await screen.findByTestId('fair-price-midpoint')).toHaveTextContent('৳ ৪৪.৭৫ / কেজি')
    first.unmount()

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, () =>
        HttpResponse.json({
          ...MOCK_FAIR_PRICE,
          minimum: '40.00',
          maximum: '50.00',
          midpoint: undefined,
        }),
      ),
    )
    renderFairPrice()
    const midpoint = await screen.findByTestId('fair-price-midpoint')
    expect(midpoint).toHaveTextContent('তথ্য পাওয়া যায়নি')
    expect(midpoint).not.toHaveTextContent('৪৫')
  })

  it('renders generic breakdown inputs dynamically and preserves decimal precision in Bangla digits', async () => {
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, () =>
        HttpResponse.json({
          ...MOCK_FAIR_PRICE,
          minimum: '41.855',
          maximum: '46.205',
          breakdown: [
            { name: 'বীজ ও সার খরচ', value: '28.125', source_label: 'কৃষি জরিপ' },
            { name: 'পরিবহন ব্যয়', value: '5.50', source_label: null },
          ],
        } satisfies PriceRange),
      ),
    )

    renderFairPrice()
    expect(await screen.findByTestId('fair-price-range')).toHaveTextContent('৳ ৪১.৮৫৫ – ৪৬.২০৫ / কেজি')
    expect(screen.getByText('বীজ ও সার খরচ')).toBeInTheDocument()
    expect(screen.getByText('৳ ২৮.১২৫')).toBeInTheDocument()
    expect(screen.getByText(/কৃষি জরিপ/)).toBeInTheDocument()
    expect(screen.getByText('পরিবহন ব্যয়')).toBeInTheDocument()
    expect(screen.getByText('৳ ৫.৫০')).toBeInTheDocument()
  })

  it('shows formula inputs with their sources and formats weights as percentages', async () => {
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, () =>
        HttpResponse.json({
          ...MOCK_FAIR_PRICE,
          inputs: {
            cost_weight: { value: '0.6', source: 'Pilot configuration' },
            local_market_median: { value: '44.85', sources: ['DAM market source'] },
          },
        } satisfies PriceRange),
      ),
    )

    renderFairPrice()
    expect(await screen.findByText('খরচের ওজন')).toBeInTheDocument()
    expect(screen.getByText('৬০%')).toBeInTheDocument()
    expect(screen.getByText('৳ ৪৪.৮৫')).toBeInTheDocument()
    expect(screen.getByText(/DAM market source/)).toBeInTheDocument()
  })

  it('hides simulated badge when is_simulated is false or missing', async () => {
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, () =>
        HttpResponse.json({
          ...MOCK_FAIR_PRICE,
          simulated: false,
          is_simulated: false,
        }),
      ),
    )
    const first = renderFairPrice()
    await screen.findByTestId('fair-price-range')
    expect(screen.queryByTestId('simulated-badge')).not.toBeInTheDocument()
    first.unmount()

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, () => {
        const { simulated: _omit, ...rest } = MOCK_FAIR_PRICE
        return HttpResponse.json(rest)
      }),
    )
    renderFairPrice()
    await screen.findByTestId('fair-price-range')
    expect(screen.queryByTestId('simulated-badge')).not.toBeInTheDocument()
  })

  it('shows loading state without fake prices while fetching', async () => {
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, async () => {
        await delay(120)
        return HttpResponse.json(MOCK_FAIR_PRICE)
      }),
    )

    renderFairPrice()
    const loadingCard = await screen.findByRole('status')
    expect(loadingCard).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByTestId('fair-price-range')).not.toBeInTheDocument()
  })

  it('handles 500 error in Bangla without exposing raw server error and recovers on retry', async () => {
    const user = userEvent.setup()
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })

    let attempts = 0
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, () => {
        attempts += 1
        if (attempts === 1) {
          return HttpResponse.json({ detail: 'Internal SQL stack trace secret' }, { status: 500 })
        }
        return HttpResponse.json(MOCK_FAIR_PRICE)
      }),
    )

    renderFairPrice()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('ন্যায্য দামের তথ্য লোড করতে সমস্যা হয়েছে')
    expect(alert).not.toHaveTextContent('Internal SQL stack trace secret')

    await user.click(screen.getByRole('button', { name: /আবার চেষ্টা করুন/ }))
    expect(await screen.findByTestId('fair-price-range')).toHaveTextContent('৳ ৪১.৮০ – ৪৬.২০ / কেজি')
    expect(attempts).toBe(2)
  })

  it('renders empty state cleanly on 404 or empty breakdown array', async () => {
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, () =>
        HttpResponse.json({ detail: 'Not found' }, { status: 404 }),
      ),
    )

    const first = renderFairPrice()
    expect(
      await screen.findByRole('heading', { name: /এই অবস্থান ও ফসলের জন্য এখনো দামের তথ্য নেই/ }),
    ).toBeInTheDocument()
    first.unmount()

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, () =>
        HttpResponse.json({
          ...MOCK_FAIR_PRICE,
          source_label: '',
          updated_at: '',
          market_observations: [],
          breakdown: [],
        }),
      ),
    )

    renderFairPrice()
    await screen.findByTestId('fair-price-range')
    expect(screen.getByTestId('fair-price-source')).toHaveTextContent('তথ্য পাওয়া যায়নি')
    expect(screen.getByTestId('fair-price-updated')).toHaveTextContent('তথ্য পাওয়া যায়নি')
    expect(screen.getByText('কোনো বিস্তারিত উপাদানের তথ্য পাওয়া যায়নি।')).toBeInTheDocument()
  })

  it('prevents API request when farmer profile or upazila is missing', async () => {
    const fetchSpy = vi.fn()
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, () => {
        fetchSpy()
        return HttpResponse.json(MOCK_FAIR_PRICE)
      }),
    )

    const unauth = renderFairPrice()
    expect(
      await screen.findByRole('heading', { name: 'কৃষকের অবস্থান তথ্য অনুপস্থিত' }),
    ).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
    unauth.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.users.me}`, () =>
        HttpResponse.json({
          ...MOCK_USERS.farmer,
          upazila: undefined,
        }),
      ),
    )

    renderFairPrice()
    expect(
      await screen.findByRole('heading', { name: 'কৃষকের অবস্থান তথ্য অনুপস্থিত' }),
    ).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('refetches when crop or farmer upazila changes and prevents stale responses overwriting newer data', async () => {
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    const requestedParams: Array<{ crop: string | null; upazila: string | null }> = []

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, async ({ request }) => {
        const url = new URL(request.url)
        const crop = url.searchParams.get('crop')
        const upazila = url.searchParams.get('upazila')
        requestedParams.push({ crop, upazila })

        if (crop === 'onion') {
          await delay(120)
          return HttpResponse.json({ ...MOCK_FAIR_PRICE, crop: 'onion', minimum: '10.00', maximum: '20.00' })
        }
        return HttpResponse.json({ ...MOCK_FAIR_PRICE, crop: crop ?? 'potato', minimum: '30.00', maximum: '35.00' })
      }),
    )

    const view = renderFairPrice('/farmer/price', 'onion')
    await waitFor(() => {
      expect(requestedParams.some((p) => p.crop === 'onion')).toBe(true)
    })

    // Switch crop while first request is still in-flight
    view.rerenderWithCrop('potato')
    expect(await screen.findByTestId('fair-price-range')).toHaveTextContent('৳ ৩০.০০ – ৩৫.০০ / কেজি')

    // Wait past the stale request's delay to ensure stale response does not overwrite newer result
    await delay(150)
    expect(screen.getByTestId('fair-price-range')).toHaveTextContent('৳ ৩০.০০ – ৩৫.০০ / কেজি')
    expect(requestedParams.some((p) => p.crop === 'potato')).toBe(true)
    view.unmount()

    // Now test farmer upazila change triggers request with updated upazila
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.users.me}`, () =>
        HttpResponse.json({ ...MOCK_USERS.farmer, upazila: 'Pabna Sadar', district: 'Pabna' }),
      ),
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, ({ request }) => {
        const url = new URL(request.url)
        const upazila = url.searchParams.get('upazila')
        requestedParams.push({ crop: url.searchParams.get('crop'), upazila })
        return HttpResponse.json({ ...MOCK_FAIR_PRICE, upazila: upazila ?? '', minimum: '52.00', maximum: '58.00' })
      }),
    )

    function RefreshTrigger() {
      const { refreshUser } = useAuth()
      return (
        <button type="button" onClick={() => void refreshUser()}>
          Refresh profile
        </button>
      )
    }

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const upazilaView = render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/farmer/price']}>
            <Routes>
              <Route
                path="/farmer/price"
                element={
                  <>
                    <RefreshTrigger />
                    <FairPrice />
                  </>
                }
              />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    )

    expect(await screen.findByTestId('fair-price-location')).toHaveTextContent('Pabna Sadar')
    expect(requestedParams.some((p) => p.upazila === 'Pabna Sadar')).toBe(true)

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.users.me}`, () =>
        HttpResponse.json({ ...MOCK_USERS.farmer, upazila: 'Rajbari Sadar', district: 'Rajbari' }),
      ),
    )

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Refresh profile' }))
    expect(await screen.findByTestId('fair-price-location')).toHaveTextContent('Rajbari Sadar')
    expect(requestedParams.some((p) => p.upazila === 'Rajbari Sadar')).toBe(true)
    upazilaView.unmount()
  })
})
