import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../App'
import { clearAuthTokens, storeAuthTokens } from '../../api/client'
import { API_BASE_URL, ENDPOINTS } from '../../api/endpoints'
import type { Lot, StockDeclaration as StockDeclarationPayload } from '../../api/types'
import { AuthProvider } from '../../auth/AuthContext'
import { ProtectedRoute } from '../../auth/ProtectedRoute'
import i18n from '../../i18n'
import { MOCK_LOTS } from '../../mocks/fixtures'
import { server } from '../../mocks/server'
import { StockDeclaration } from './StockDeclaration'

const apiUrl = (path: string) => `${API_BASE_URL}${path}`

function renderStockDeclaration(lotId = 'lot-002') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[`/buyer/lots/${lotId}/declare-stock`]}>
          <Routes>
            <Route path="/login" element={<div>Login page</div>} />
            <Route path="/buyer/lots" element={<div>Buyer lots page</div>} />
            <Route
              path="/buyer/lots/:id/declare-stock"
              element={
                <ProtectedRoute allowedRoles={['buyer']}>
                  <StockDeclaration />
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

function renderRealStockDeclarationApp(lotId = 'lot-002') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[`/buyer/lots/${lotId}/declare-stock`]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('Buyer StockDeclaration flow (Phase 7.1)', () => {
  beforeEach(async () => {
    vi.stubEnv('VITE_ENABLE_MOCK_AUTH', 'false')
    storeAuthTokens({ access_token: 'mock-dev-access-token-buyer' })
    await i18n.changeLanguage('bn')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('enforces authentication and buyer-only role guard through AppRoutes', async () => {
    clearAuthTokens()
    const unauthView = renderRealStockDeclarationApp('lot-002')
    expect(await screen.findByRole('heading', { name: 'আবার স্বাগতম' })).toBeInTheDocument()
    unauthView.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    const wrongRoleView = renderRealStockDeclarationApp('lot-002')
    expect(await screen.findByRole('heading', { name: 'প্রবেশাধিকার নেই' })).toBeInTheDocument()
    expect(screen.queryByLabelText('মজুতের উদ্দেশ্য')).not.toBeInTheDocument()
    wrongRoleView.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token-buyer' })
    renderRealStockDeclarationApp('lot-002')
    expect(
      await screen.findByRole('heading', { name: 'মজুতের উদ্দেশ্য ও সংরক্ষণ ঘোষণা' }),
    ).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'মজুত ঘোষণা সংরক্ষণ করুন' })).toBeInTheDocument()
  })

  it('shows invalid ID, 404 not found, 403 unauthorized, and network retry states cleanly', async () => {
    let getLotsCount = 0
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () => {
        getLotsCount += 1
        return HttpResponse.json(MOCK_LOTS)
      }),
    )

    const invalidView = renderStockDeclaration('bad!id')
    expect(await screen.findByRole('heading', { name: 'লট আইডি সঠিক নয়' })).toBeInTheDocument()
    expect(getLotsCount).toBe(0)
    invalidView.unmount()

    const missingView = renderStockDeclaration('lot-missing')
    expect(await screen.findByRole('heading', { name: 'লটটি পাওয়া যায়নি' })).toBeInTheDocument()
    const backLinks = screen.getAllByRole('link', { name: /মজুত তালিকায় ফিরুন/ })
    expect(backLinks.length).toBeGreaterThanOrEqual(1)
    expect(backLinks[0]).toHaveAttribute('href', '/buyer/lots')
    missingView.unmount()

    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () =>
        HttpResponse.json([
          {
            ...MOCK_LOTS[1],
            buyer_id: 'usr-buyer-other',
          },
        ]),
      ),
    )
    const foreignView = renderStockDeclaration('lot-002')
    expect(await screen.findByRole('heading', { name: 'প্রবেশাধিকার নেই' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'মজুত ঘোষণা সংরক্ষণ করুন' })).not.toBeInTheDocument()
    foreignView.unmount()

    let attempt = 0
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () => {
        attempt += 1
        if (attempt === 1) {
          return HttpResponse.error()
        }
        return HttpResponse.json(MOCK_LOTS)
      }),
    )

    const user = userEvent.setup()
    renderStockDeclaration('lot-002')
    expect(await screen.findByRole('heading', { name: 'তথ্য লোড করা যায়নি' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /আবার চেষ্টা করুন/ }))
    expect(await screen.findByRole('heading', { name: 'নতুন মজুত ঘোষণা ফর্ম' })).toBeInTheDocument()
  })

  it('renders read-only lot metadata without farmer phone PII and renders already-declared lots read-only', async () => {
    renderStockDeclaration('lot-001')

    expect(
      await screen.findByRole('heading', { name: 'মজুতের ঘোষণা আগেই নথিভুক্ত হয়েছে' }),
    ).toBeInTheDocument()
    expect(screen.getByText('lot-001')).toBeInTheDocument()
    expect(screen.getByText('পেঁয়াজ')).toBeInTheDocument()
    expect(screen.getByText(/৫০০\.০০০\s*কেজি/)).toBeInTheDocument()
    expect(screen.getByText(/৩৮০\.০০০\s*কেজি/)).toBeInTheDocument()
    expect(screen.getByText('সংরক্ষণ')).toBeInTheDocument()
    expect(screen.getByText('কানাইপুর গুদাম ঘর-২')).toBeInTheDocument()
    expect(screen.queryByText(/\+88017/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'মজুত ঘোষণা সংরক্ষণ করুন' })).not.toBeInTheDocument()
  })

  it('validates storage location length and expected release date before submitting', async () => {
    let postCalled = false
    server.use(
      http.post(apiUrl('/inventory/lots/:lotId/declaration'), () => {
        postCalled = true
        return HttpResponse.json(MOCK_LOTS[0])
      }),
    )

    const user = userEvent.setup()
    renderStockDeclaration('lot-002')

    const submitBtn = await screen.findByRole('button', { name: 'মজুত ঘোষণা সংরক্ষণ করুন' })
    const locationInput = screen.getByLabelText('সংরক্ষণ বা গুদামের স্থান')
    const dateInput = screen.getByLabelText('প্রত্যাশিত ছাড়ের তারিখ')

    await user.click(submitBtn)
    expect(
      await screen.findByText('অনুগ্রহ করে সংরক্ষণ বা গুদামের স্থান লিখুন।'),
    ).toBeInTheDocument()
    expect(screen.getByText('প্রত্যাশিত ছাড়ের তারিখ নির্বাচন করুন।')).toBeInTheDocument()
    expect(postCalled).toBe(false)

    await user.type(locationInput, 'ক')
    await user.type(dateInput, '2020-01-01')
    await user.click(submitBtn)
    expect(
      await screen.findByText(/সংরক্ষণ স্থানের বিবরণ কমপক্ষে ২ অক্ষরের হতে হবে।/),
    ).toBeInTheDocument()
    expect(
      screen.getByText('প্রত্যাশিত ছাড়ের তারিখ আজকের আগের তারিখ হতে পারবে না।'),
    ).toBeInTheDocument()
    expect(postCalled).toBe(false)

    await user.clear(locationInput)
    await user.click(locationInput)
    await user.paste('ক'.repeat(161))
    await user.click(submitBtn)
    expect(
      await screen.findByText(/সংরক্ষণ স্থানের বিবরণ সর্বোচ্চ ১৬০ অক্ষরের মধ্যে হতে হবে।/),
    ).toBeInTheDocument()
    expect(postCalled).toBe(false)
  })

  it('prevents duplicate submissions while in-flight, handles API error preservation & 409 refresh, and saves valid declarations', async () => {
    let postCount = 0
    let capturedPayload: StockDeclarationPayload | null = null
    let mode: '422' | '500' | 'network' | '409' | 'success' = '422'
    let serverLot: Lot = { ...MOCK_LOTS[1] }

    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () => HttpResponse.json([serverLot])),
      http.post(apiUrl('/inventory/lots/:lotId/declaration'), async ({ request }) => {
        postCount += 1
        capturedPayload = (await request.json()) as StockDeclarationPayload

        if (mode === '422') {
          return HttpResponse.json({ detail: 'Invalid declaration' }, { status: 422 })
        }
        if (mode === '500') {
          return HttpResponse.json({ detail: 'Server failure' }, { status: 500 })
        }
        if (mode === 'network') {
          return HttpResponse.error()
        }
        if (mode === '409') {
          serverLot = {
            ...serverLot,
            purpose: 'resale',
            storage_location: 'অন্য গুদাম',
            expected_release_date: '2026-12-25T00:00:00Z',
          }
          return HttpResponse.json(
            { detail: 'A declaration already exists; corrections must be recorded as new audit events' },
            { status: 409 },
          )
        }

        await delay(80)
        serverLot = {
          ...serverLot,
          purpose: capturedPayload.purpose,
          storage_location: capturedPayload.storage_location,
          expected_release_date: `${capturedPayload.expected_release_date}T00:00:00Z`,
        }
        return HttpResponse.json(serverLot)
      }),
    )

    const user = userEvent.setup()
    renderStockDeclaration('lot-002')

    const purposeSelect = await screen.findByLabelText('মজুতের উদ্দেশ্য')
    const locationInput = screen.getByLabelText('সংরক্ষণ বা গুদামের স্থান')
    const dateInput = screen.getByLabelText('প্রত্যাশিত ছাড়ের তারিখ')
    const submitBtn = screen.getByRole('button', { name: 'মজুত ঘোষণা সংরক্ষণ করুন' })

    const futureDate = new Date(Date.now() + 7 * 86400 * 1000).toISOString().slice(0, 10)
    await user.selectOptions(purposeSelect, 'wholesale')
    await user.type(locationInput, '  ফরিদপুর সদর কোল্ড স্টোরেজ-১  ')
    await user.type(dateInput, futureDate)

    // 422 preserves input
    await user.click(submitBtn)
    expect(
      await screen.findByText('জমাকৃত তথ্য সঠিক ফরম্যাটে নেই। অনুগ্রহ করে ঘরগুলো যাচাই করুন।'),
    ).toBeInTheDocument()
    expect(locationInput).toHaveValue('  ফরিদপুর সদর কোল্ড স্টোরেজ-১  ')

    // 500 preserves input
    mode = '500'
    await user.click(submitBtn)
    expect(
      await screen.findByText('মজুত ঘোষণা সংরক্ষণ করা যায়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।'),
    ).toBeInTheDocument()

    // Network error preserves input
    mode = 'network'
    await user.click(submitBtn)
    expect(
      await screen.findByText(
        'সার্ভারের সঙ্গে সংযোগ পাওয়া যায়নি। আপনার লেখা সংরক্ষিত আছে—আবার চেষ্টা করুন।',
      ),
    ).toBeInTheDocument()

    // Success + duplicate click lock
    mode = 'success'
    postCount = 0
    await user.dblClick(submitBtn)

    await waitFor(() => {
      expect(postCount).toBe(1)
    })
    expect(capturedPayload).toEqual({
      purpose: 'wholesale',
      storage_location: 'ফরিদপুর সদর কোল্ড স্টোরেজ-১',
      expected_release_date: futureDate,
    })

    expect(
      await screen.findByText('মজুতের ঘোষণা সফলভাবে সংরক্ষিত হয়েছে এবং অডিট লগে নথিভুক্ত হয়েছে।'),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { name: 'মজুতের ঘোষণা আগেই নথিভুক্ত হয়েছে' }),
    ).toBeInTheDocument()
    expect(screen.getByText('পাইকারি বিতরণ')).toBeInTheDocument()
    expect(screen.getByText('ফরিদপুর সদর কোল্ড স্টোরেজ-১')).toBeInTheDocument()
  })

  it('handles 409 Conflict during declaration by alerting in Bangla and refreshing the lot', async () => {
    const futureDate = new Date(Date.now() + 7 * 86400 * 1000).toISOString().slice(0, 10)
    let serverLot: Lot = { ...MOCK_LOTS[1] }

    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () => HttpResponse.json([serverLot])),
      http.post(apiUrl('/inventory/lots/:lotId/declaration'), () => {
        serverLot = {
          ...serverLot,
          purpose: 'resale',
          storage_location: 'অন্য গুদাম',
          expected_release_date: '2026-12-25T00:00:00Z',
        }
        return HttpResponse.json(
          { detail: 'A declaration already exists; corrections must be recorded as new audit events' },
          { status: 409 },
        )
      }),
    )

    const user = userEvent.setup()
    renderStockDeclaration('lot-002')

    const locationInput = await screen.findByLabelText('সংরক্ষণ বা গুদামের স্থান')
    const dateInput = screen.getByLabelText('প্রত্যাশিত ছাড়ের তারিখ')
    const submitBtn = screen.getByRole('button', { name: 'মজুত ঘোষণা সংরক্ষণ করুন' })

    await user.type(locationInput, 'টেস্ট গুদাম')
    await user.type(dateInput, futureDate)
    await user.click(submitBtn)

    expect(
      await screen.findByRole('heading', { name: 'মজুতের ঘোষণা আগেই নথিভুক্ত হয়েছে' }),
    ).toBeInTheDocument()
    expect(screen.getByText('পুনর্বিক্রয়')).toBeInTheDocument()
    expect(screen.getByText('অন্য গুদাম')).toBeInTheDocument()
  })

  it('renders cleanly in English when language is switched to en', async () => {
    await i18n.changeLanguage('en')
    renderStockDeclaration('lot-002')

    expect(
      await screen.findByRole('heading', { name: 'Submit stock declaration' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Onion')).toBeInTheDocument()
    expect(screen.getByLabelText('Stock purpose')).toBeInTheDocument()
    expect(screen.getByLabelText('Storage location / facility')).toBeInTheDocument()
    expect(screen.getByLabelText('Expected release date')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save stock declaration' })).toBeInTheDocument()
  })

  it('handles loading state, submit-disabled loading state, strict purpose options, empty/unexpected/403 responses, and missing route param', async () => {
    // Missing route param renders invalid ID without network fetch
    const missingParamQueryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const missingParamView = render(
      <QueryClientProvider client={missingParamQueryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/buyer/lots/declare-stock']}>
            <Routes>
              <Route
                path="/buyer/lots/declare-stock"
                element={
                  <ProtectedRoute allowedRoles={['buyer']}>
                    <StockDeclaration />
                  </ProtectedRoute>
                }
              />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    )
    expect(await screen.findByRole('heading', { name: 'লট আইডি সঠিক নয়' })).toBeInTheDocument()
    missingParamView.unmount()

    // Initial loading skeleton, then empty array => not found
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), async () => {
        await delay(80)
        return HttpResponse.json([])
      }),
    )
    const emptyView = renderStockDeclaration('lot-002')
    expect(await screen.findByText('লটের তথ্য লোড হচ্ছে…')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true')
    expect(await screen.findByRole('heading', { name: 'লটটি পাওয়া যায়নি' })).toBeInTheDocument()
    emptyView.unmount()

    // Unexpected non-array API response
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () => HttpResponse.json({ unexpected: true })),
    )
    const unexpectedView = renderStockDeclaration('lot-002')
    expect(await screen.findByRole('heading', { name: 'তথ্য লোড করা যায়নি' })).toBeInTheDocument()
    unexpectedView.unmount()

    // 403 on GET /inventory/lots
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () =>
        HttpResponse.json({ detail: 'Forbidden' }, { status: 403 }),
      ),
    )
    const getForbiddenView = renderStockDeclaration('lot-002')
    expect(await screen.findByRole('heading', { name: 'প্রবেশাধিকার নেই' })).toBeInTheDocument()
    getForbiddenView.unmount()

    // Strict purpose options, submit button disabled while pending, and 403 on POST declaration
    const futureDate = new Date(Date.now() + 5 * 86400 * 1000).toISOString().slice(0, 10)
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () => HttpResponse.json(MOCK_LOTS)),
      http.post(apiUrl('/inventory/lots/:lotId/declaration'), async () => {
        await delay(90)
        return HttpResponse.json({ detail: 'This lot belongs to another buyer' }, { status: 403 })
      }),
    )

    const user = userEvent.setup()
    renderStockDeclaration('lot-custom-002')

    // Verify missing lot-custom-002 cleanly first when server returns MOCK_LOTS without it
    expect(await screen.findByRole('heading', { name: 'লটটি পাওয়া যায়নি' })).toBeInTheDocument()

    // Now return undeclared custom route lot ID
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () =>
        HttpResponse.json([{ ...MOCK_LOTS[1], id: 'lot-custom-99' }]),
      ),
    )
    const customView = renderStockDeclaration('lot-custom-99')
    const purposeSelect = (await screen.findAllByLabelText('মজুতের উদ্দেশ্য'))[0] as HTMLSelectElement
    expect(Array.from(purposeSelect.options).map((o) => o.value)).toEqual([
      'storage',
      'resale',
      'wholesale',
      'processing',
      'other',
    ])
    expect(screen.getByRole('heading', { name: 'lot-custom-99' })).toBeInTheDocument()

    const locationInput = screen.getByLabelText('সংরক্ষণ বা গুদামের স্থান')
    const dateInput = screen.getByLabelText('প্রত্যাশিত ছাড়ের তারিখ')
    const submitBtn = screen.getByRole('button', { name: 'মজুত ঘোষণা সংরক্ষণ করুন' })

    await user.type(locationInput, 'নতুন গুদাম ঘর')
    await user.type(dateInput, futureDate)
    await user.click(submitBtn)

    await waitFor(() => {
      expect(submitBtn).toBeDisabled()
      expect(submitBtn).toHaveTextContent('সংরক্ষণ করা হচ্ছে…')
    })

    expect(
      await screen.findByText('এই লটের ঘোষণা জমা দেওয়ার অনুমতি আপনার অ্যাকাউন্টের নেই।'),
    ).toBeInTheDocument()
    customView.unmount()
  })
})
