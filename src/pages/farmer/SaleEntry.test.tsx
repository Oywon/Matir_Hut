import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { storeAuthTokens } from '../../api/client'
import { API_BASE_URL, ENDPOINTS } from '../../api/endpoints'
import { AuthProvider } from '../../auth/AuthContext'
import i18n from '../../i18n'
import { getTodayLocalDate } from '../../i18n/format'
import { MOCK_BUYERS, MOCK_FAIR_PRICE, MOCK_TRANSACTIONS } from '../../mocks/fixtures'
import { server } from '../../mocks/server'
import { FarmerLotsPage } from '../FarmerPages'
import { SaleEntry } from './SaleEntry'

function LocationDisplay() {
  const location = useLocation()
  return <div data-testid="current-path">{location.pathname}</div>
}

function renderSaleEntry(options: { supportedCrops?: readonly string[] } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  const view = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/farmer/sale']}>
          <LocationDisplay />
          <Routes>
            <Route
              path="/farmer/sale"
              element={<SaleEntry supportedCrops={options.supportedCrops} />}
            />
            <Route path="/farmer/lots" element={<FarmerLotsPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )

  return { ...view, queryClient }
}

async function waitForSaleFormReady() {
  await screen.findByText('৳ ৪১.৮০ – ৪৬.২০ / কেজি')
  await screen.findByRole('option', { name: MOCK_BUYERS[0].name })
}

describe('Farmer SaleEntry screen', () => {
  beforeEach(async () => {
    vi.stubEnv('VITE_ENABLE_MOCK_AUTH', 'false')
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    await i18n.changeLanguage('bn')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  // 2. Form rendering tests
  it('renders all accessible form fields, supported crop options, buyer options, and submit button', async () => {
    renderSaleEntry()
    await waitForSaleFormReady()

    const cropSelect = screen.getByLabelText('ফসল')
    expect(cropSelect).toHaveValue('onion')
    expect(screen.getByRole('option', { name: 'পেঁয়াজ' })).toBeInTheDocument()

    expect(screen.getByLabelText('পরিমাণ (কেজি)')).toBeInTheDocument()
    expect(screen.getByLabelText('দাম / কেজি (৳)')).toBeInTheDocument()
    expect(screen.getByLabelText('বিক্রির তারিখ')).toHaveValue(getTodayLocalDate())

    const buyerSelect = screen.getByLabelText('ক্রেতা')
    expect(buyerSelect).toBeInTheDocument()
    expect(screen.getByRole('option', { name: MOCK_BUYERS[0].name })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: MOCK_BUYERS[1].name })).toBeInTheDocument()

    expect(screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ })).toBeInTheDocument()
  })

  // 3. Validation tests
  it('rejects zero, negative, invalid numbers, future dates, missing crop/buyer in Bangla without calling createLot', async () => {
    const user = userEvent.setup()
    const createSpy = vi.fn()
    server.use(
      http.post(`${API_BASE_URL}${ENDPOINTS.transactions.create}`, () => {
        createSpy()
        return HttpResponse.json(MOCK_TRANSACTIONS[0], { status: 201 })
      }),
    )

    // Missing crop when no supported crops are configured
    const noCropView = renderSaleEntry({ supportedCrops: [] })
    await screen.findByRole('option', { name: MOCK_BUYERS[0].name })
    await user.click(screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ }))
    expect(await screen.findByText('সঠিক ফসল নির্বাচন করুন।')).toBeInTheDocument()
    expect(createSpy).not.toHaveBeenCalled()
    noCropView.unmount()

    renderSaleEntry()
    await waitForSaleFormReady()

    // Missing buyer / empty inputs
    await user.click(screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ }))
    expect(screen.getAllByText('এই ঘরটি পূরণ করা আবশ্যক।').length).toBeGreaterThanOrEqual(3)
    expect(createSpy).not.toHaveBeenCalled()

    // Zero quantity and zero price
    await user.type(screen.getByLabelText('পরিমাণ (কেজি)'), '0')
    await user.type(screen.getByLabelText('দাম / কেজি (৳)'), '0')
    await user.click(screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ }))
    expect(
      await screen.findByText('শূন্যের চেয়ে বড় সঠিক পরিমাণ দিন (সর্বোচ্চ ৩ দশমিক ঘর)।'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('শূন্যের চেয়ে বড় সঠিক দাম দিন (সর্বোচ্চ ২ দশমিক ঘর)।'),
    ).toBeInTheDocument()

    // Negative quantity & price
    await user.clear(screen.getByLabelText('পরিমাণ (কেজি)'))
    await user.type(screen.getByLabelText('পরিমাণ (কেজি)'), '-10')
    await user.clear(screen.getByLabelText('দাম / কেজি (৳)'))
    await user.type(screen.getByLabelText('দাম / কেজি (৳)'), '-5')
    await user.click(screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ }))
    expect(
      await screen.findByText('শূন্যের চেয়ে বড় সঠিক পরিমাণ দিন (সর্বোচ্চ ৩ দশমিক ঘর)।'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('শূন্যের চেয়ে বড় সঠিক দাম দিন (সর্বোচ্চ ২ দশমিক ঘর)।'),
    ).toBeInTheDocument()

    // Invalid mixed text and future sale date
    await user.clear(screen.getByLabelText('পরিমাণ (কেজি)'))
    await user.type(screen.getByLabelText('পরিমাণ (কেজি)'), '১২abc')
    await user.clear(screen.getByLabelText('দাম / কেজি (৳)'))
    await user.type(screen.getByLabelText('দাম / কেজি (৳)'), '45.123')
    const dateInput = screen.getByLabelText('বিক্রির তারিখ')
    await user.clear(dateInput)
    await user.type(dateInput, '2099-01-01')
    await user.click(screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ }))

    expect(
      await screen.findByText('শূন্যের চেয়ে বড় সঠিক পরিমাণ দিন (সর্বোচ্চ ৩ দশমিক ঘর)।'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('শূন্যের চেয়ে বড় সঠিক দাম দিন (সর্বোচ্চ ২ দশমিক ঘর)।'),
    ).toBeInTheDocument()
    expect(screen.getByText('ভবিষ্যতের বিক্রির তারিখ দেওয়া যাবে না।')).toBeInTheDocument()
    expect(createSpy).not.toHaveBeenCalled()
  })

  // 4. Bangla & English digit normalization tests
  it('accepts Bangla and English digits, preserves decimals, and submits normalized numeric strings', async () => {
    const user = userEvent.setup()
    let submittedPayload: Record<string, unknown> | null = null

    server.use(
      http.post(`${API_BASE_URL}${ENDPOINTS.transactions.create}`, async ({ request }) => {
        submittedPayload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(MOCK_TRANSACTIONS[0], { status: 201 })
      }),
    )

    renderSaleEntry()
    await waitForSaleFormReady()

    await user.type(screen.getByLabelText('পরিমাণ (কেজি)'), '১২৫')
    await user.type(screen.getByLabelText('দাম / কেজি (৳)'), '৪৫.০০')
    await user.selectOptions(screen.getByLabelText('ক্রেতা'), MOCK_BUYERS[0].id)
    await user.click(screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ }))

    await waitFor(() => {
      expect(submittedPayload).toEqual({
        buyer_id: MOCK_BUYERS[0].id,
        crop: 'onion',
        quantity_kg: '125',
        price_per_kg: '45.00',
        district: 'Faridpur',
        upazila: 'Faridpur Sadar',
        sale_date: getTodayLocalDate(),
      })
    })
  })

  it('normalizes Bangla decimal quantities like ১২.৫০ and English digits accurately', async () => {
    const user = userEvent.setup()
    let submittedPayload: Record<string, unknown> | null = null

    server.use(
      http.post(`${API_BASE_URL}${ENDPOINTS.transactions.create}`, async ({ request }) => {
        submittedPayload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(MOCK_TRANSACTIONS[0], { status: 201 })
      }),
    )

    renderSaleEntry()
    await waitForSaleFormReady()

    await user.type(screen.getByLabelText('পরিমাণ (কেজি)'), '১২.৫০')
    await user.type(screen.getByLabelText('দাম / কেজি (৳)'), '42.50')
    await user.selectOptions(screen.getByLabelText('ক্রেতা'), MOCK_BUYERS[1].id)
    await user.click(screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ }))

    await waitFor(() => {
      expect(submittedPayload?.quantity_kg).toBe('12.50')
      expect(submittedPayload?.price_per_kg).toBe('42.50')
      expect(submittedPayload?.buyer_id).toBe(MOCK_BUYERS[1].id)
    })
  })

  // 5. Fair-price warning and confirmation tests
  it('handles fair-price boundaries, warning visibility, checkbox toggle, and confirmation resets', async () => {
    const user = userEvent.setup()
    const createSpy = vi.fn()
    const requestedCrops: Array<string | null> = []

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, ({ request }) => {
        const url = new URL(request.url)
        const crop = url.searchParams.get('crop')
        requestedCrops.push(crop)
        if (crop === 'potato') {
          return HttpResponse.json({
            ...MOCK_FAIR_PRICE,
            crop: 'potato',
            minimum: '25.00',
            maximum: '30.00',
          })
        }
        return HttpResponse.json(MOCK_FAIR_PRICE)
      }),
      http.post(`${API_BASE_URL}${ENDPOINTS.transactions.create}`, () => {
        createSpy()
        return HttpResponse.json(MOCK_TRANSACTIONS[0], { status: 201 })
      }),
    )

    const { queryClient } = renderSaleEntry({ supportedCrops: ['onion', 'potato'] })
    await waitForSaleFormReady()

    const priceInput = screen.getByLabelText('দাম / কেজি (৳)')
    const submitBtn = screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ })
    const warningText = '⚠️ এই দাম আজকের ন্যায্য রেঞ্জের বাইরে। আপনি নিজের সিদ্ধান্ত নিতে পারেন।'

    // Inside range & inclusive boundaries (41.80, 44.00, 46.20) show no warning
    for (const validPrice of ['44.00', '41.80', '46.20']) {
      await user.clear(priceInput)
      await user.type(priceInput, validPrice)
      expect(screen.queryByText(warningText)).not.toBeInTheDocument()
      expect(submitBtn).toBeEnabled()
    }

    // Below minimum shows warning & disables submit until confirmed
    await user.clear(priceInput)
    await user.type(priceInput, '35')
    expect(await screen.findByText(warningText)).toBeInTheDocument()
    const checkbox = screen.getByRole('checkbox', { name: 'তবুও জমা দিন' })
    expect(checkbox).not.toBeChecked()
    expect(submitBtn).toBeDisabled()
    expect(createSpy).not.toHaveBeenCalled()

    // Above maximum also shows warning
    await user.clear(priceInput)
    await user.type(priceInput, '60')
    expect(await screen.findByText(warningText)).toBeInTheDocument()
    expect(submitBtn).toBeDisabled()

    // Checking enables submit; unchecking disables again
    const activeCheckbox = screen.getByRole('checkbox', { name: 'তবুও জমা দিন' })
    await user.click(activeCheckbox)
    expect(activeCheckbox).toBeChecked()
    expect(submitBtn).toBeEnabled()

    await user.click(activeCheckbox)
    expect(activeCheckbox).not.toBeChecked()
    expect(submitBtn).toBeDisabled()

    // Check again, then change price -> confirmation resets
    await user.click(activeCheckbox)
    expect(activeCheckbox).toBeChecked()
    await user.clear(priceInput)
    await user.type(priceInput, '65')
    expect(screen.getByRole('checkbox', { name: 'তবুও জমা দিন' })).not.toBeChecked()
    expect(submitBtn).toBeDisabled()

    // Check again, then change crop -> confirmation resets & new fair-price request fires
    await user.click(screen.getByRole('checkbox', { name: 'তবুও জমা দিন' }))
    await user.selectOptions(screen.getByLabelText('ফসল'), 'potato')
    await screen.findByText('৳ ২৫.০০ – ৩০.০০ / কেজি')
    expect(requestedCrops).toContain('potato')
    expect(screen.getByRole('checkbox', { name: 'তবুও জমা দিন' })).not.toBeChecked()

    // Check again, then change fair-price range -> confirmation resets
    await user.click(screen.getByRole('checkbox', { name: 'তবুও জমা দিন' }))
    expect(screen.getByRole('checkbox', { name: 'তবুও জমা দিন' })).toBeChecked()

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, () =>
        HttpResponse.json({
          ...MOCK_FAIR_PRICE,
          crop: 'potato',
          minimum: '28.00',
          maximum: '34.00',
        }),
      ),
    )
    await queryClient.invalidateQueries({ queryKey: ['fair-range'] })
    await screen.findByText('৳ ২৮.০০ – ৩৪.০০ / কেজি')
    expect(screen.getByRole('checkbox', { name: 'তবুও জমা দিন' })).not.toBeChecked()

    // Confirm and submit out-of-range sale
    await user.type(screen.getByLabelText('পরিমাণ (কেজি)'), '100')
    await user.selectOptions(screen.getByLabelText('ক্রেতা'), MOCK_BUYERS[0].id)
    await user.click(screen.getByRole('checkbox', { name: 'তবুও জমা দিন' }))
    await user.click(submitBtn)

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1)
    })
  })

  // 6. Fair-price loading and failure tests
  it('disables submit while fair-price is loading and allows normal submission when fair-price fails', async () => {
    const user = userEvent.setup()
    let releasePrice!: () => void
    const priceGate = new Promise<void>((resolve) => {
      releasePrice = resolve
    })
    let shouldFail = true
    const createSpy = vi.fn()

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.prices.fairRange}`, async () => {
        await priceGate
        if (shouldFail) {
          return HttpResponse.json({ detail: 'Service down' }, { status: 500 })
        }
        return HttpResponse.json(MOCK_FAIR_PRICE)
      }),
      http.post(`${API_BASE_URL}${ENDPOINTS.transactions.create}`, () => {
        createSpy()
        return HttpResponse.json(MOCK_TRANSACTIONS[0], { status: 201 })
      }),
    )

    renderSaleEntry()
    await screen.findByRole('option', { name: MOCK_BUYERS[0].name })

    expect(screen.getAllByText('আজকের ন্যায্য দামের রেঞ্জ লোড হচ্ছে…').length).toBeGreaterThanOrEqual(1)
    const submitBtn = screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ })
    expect(submitBtn).toBeDisabled()

    shouldFail = true
    releasePrice()

    expect(
      await screen.findByText('ন্যায্য দামের তথ্য পাওয়া যায়নি; তবুও আপনি বিক্রি জমা দিতে পারেন।'),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('⚠️ এই দাম আজকের ন্যায্য রেঞ্জের বাইরে। আপনি নিজের সিদ্ধান্ত নিতে পারেন।'),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/৳ ৪১.৮০/)).not.toBeInTheDocument()
    expect(submitBtn).toBeEnabled()

    await user.type(screen.getByLabelText('পরিমাণ (কেজি)'), '50')
    await user.type(screen.getByLabelText('দাম / কেজি (৳)'), '10')
    await user.selectOptions(screen.getByLabelText('ক্রেতা'), MOCK_BUYERS[0].id)
    await user.click(submitBtn)

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1)
    })
  })

  // 7. Buyer loading, empty, error, and no fabricated ID tests
  it('handles buyer loading, empty buyer list, and buyer API errors safely without fabricating buyer IDs', async () => {
    const createSpy = vi.fn()
    let releaseBuyers!: () => void
    const buyersGate = new Promise<void>((resolve) => {
      releaseBuyers = resolve
    })

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.users.buyers}`, async () => {
        await buyersGate
        return HttpResponse.json([])
      }),
      http.post(`${API_BASE_URL}${ENDPOINTS.transactions.create}`, () => {
        createSpy()
        return HttpResponse.json(MOCK_TRANSACTIONS[0], { status: 201 })
      }),
    )

    const emptyView = renderSaleEntry()
    expect(await screen.findByRole('option', { name: 'ক্রেতার তালিকা লোড হচ্ছে…' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ })).toBeDisabled()

    releaseBuyers()
    expect(
      await screen.findByText('এখনো কোনো নিবন্ধিত ক্রেতা পাওয়া যায়নি। ক্রেতা নিবন্ধনের পর আবার চেষ্টা করুন।'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ })).toBeDisabled()
    expect(createSpy).not.toHaveBeenCalled()
    emptyView.unmount()

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.users.buyers}`, () =>
        HttpResponse.json({ detail: 'Forbidden' }, { status: 500 }),
      ),
    )
    renderSaleEntry()
    expect(await screen.findByText('ক্রেতার তালিকা লোড করা যায়নি।')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ })).toBeDisabled()
    expect(createSpy).not.toHaveBeenCalled()
  })

  // 8. Submission states, duplicate prevention, errors, refresh, and navigation
  it('prevents duplicate submissions, handles 500/network failures preserving inputs, and navigates with toast on success', async () => {
    const user = userEvent.setup()
    let createCalls = 0
    let mode: 'error500' | 'network' | 'success' = 'error500'

    server.use(
      http.post(`${API_BASE_URL}${ENDPOINTS.transactions.create}`, async () => {
        createCalls += 1
        if (mode === 'error500') {
          return HttpResponse.json({ detail: 'Raw DB stack trace' }, { status: 500 })
        }
        if (mode === 'network') {
          return HttpResponse.error()
        }
        await delay(100)
        return HttpResponse.json(MOCK_TRANSACTIONS[0], { status: 201 })
      }),
    )

    const { queryClient } = renderSaleEntry()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    await waitForSaleFormReady()

    await user.type(screen.getByLabelText('পরিমাণ (কেজি)'), '120')
    await user.type(screen.getByLabelText('দাম / কেজি (৳)'), '44')
    await user.selectOptions(screen.getByLabelText('ক্রেতা'), MOCK_BUYERS[0].id)

    // 500 failure keeps form values, shows Bangla error, does not navigate
    await user.click(screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('বিক্রির তথ্য জমা দেওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
    expect(alert).not.toHaveTextContent('Raw DB stack trace')
    expect(screen.getByTestId('current-path')).toHaveTextContent('/farmer/sale')
    expect(screen.getByLabelText('পরিমাণ (কেজি)')).toHaveValue('120')
    expect(screen.getByLabelText('দাম / কেজি (৳)')).toHaveValue('44')

    // Network failure
    mode = 'network'
    await user.click(screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'বিক্রির তথ্য জমা দেওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
    )
    expect(screen.getByTestId('current-path')).toHaveTextContent('/farmer/sale')

    // Success with rapid double click -> only one request, loading state, refresh & navigation
    mode = 'success'
    createCalls = 0
    const submitBtn = screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ })
    await user.dblClick(submitBtn)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /জমা দেওয়া হচ্ছে…/ })).toBeDisabled()
    })

    await waitFor(() => {
      expect(screen.getByTestId('current-path')).toHaveTextContent('/farmer/lots')
    })

    expect(createCalls).toBe(1)
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['transactions'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['lots'] })
    expect(await screen.findByRole('status')).toHaveTextContent(
      'বিক্রির তথ্য জমা হয়েছে। ক্রেতার নিশ্চিতকরণের অপেক্ষায় আছে।',
    )
  })
})
