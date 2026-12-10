import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../App'
import { storeAuthTokens } from '../../api/client'
import { API_BASE_URL, ENDPOINTS } from '../../api/endpoints'
import type { Transaction } from '../../api/types'
import { AuthProvider } from '../../auth/AuthContext'
import { ProtectedRoute } from '../../auth/ProtectedRoute'
import i18n from '../../i18n'
import { MOCK_BUYERS, MOCK_TRANSACTIONS } from '../../mocks/fixtures'
import { server } from '../../mocks/server'
import { LotDetail } from './LotDetail'
import { Lots } from './Lots'

function renderLotsRoutes(initialEntry: string | { pathname: string; state?: unknown } = '/farmer/lots') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/login" element={<div>Login page</div>} />
            <Route path="/farmer/sale" element={<div>Sale entry page</div>} />
            <Route
              path="/farmer/lots"
              element={
                <ProtectedRoute allowedRoles={['farmer']}>
                  <Lots />
                </ProtectedRoute>
              }
            />
            <Route
              path="/farmer/lots/:id"
              element={
                <ProtectedRoute allowedRoles={['farmer']}>
                  <LotDetail />
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

function renderRealApp(initialEntry = '/farmer/lots') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

const ALL_STATUS_FIXTURES: Transaction[] = [
  { ...MOCK_TRANSACTIONS[0], id: 'lot-pending-1', status: 'pending' },
  { ...MOCK_TRANSACTIONS[1], id: 'lot-confirmed-2', status: 'confirmed', buyer_id: 'unknown-buyer' },
  { ...MOCK_TRANSACTIONS[0], id: 'lot-released-3', status: 'released' },
  { ...MOCK_TRANSACTIONS[0], id: 'lot-rejected-4', status: 'rejected' },
  { ...MOCK_TRANSACTIONS[0], id: 'lot-unconfirmed-5', status: 'unconfirmed' },
  { ...MOCK_TRANSACTIONS[0], id: 'lot-disputed-6', status: 'disputed' },
  { ...MOCK_TRANSACTIONS[0], id: 'lot-future-7', status: 'custom_future_status' },
]

describe('Farmer Lots & LotDetail pages', () => {
  beforeEach(async () => {
    vi.stubEnv('VITE_ENABLE_MOCK_AUTH', 'false')
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    await i18n.changeLanguage('bn')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('calls transactions endpoint with Bearer token, renders all statuses with icons in Bangla, buyer names, and missing optional fields safely', async () => {
    let seenAuthHeader: string | null = null
    let inventoryLotsCalled = false

    const edgeTransactions: Transaction[] = [
      ...ALL_STATUS_FIXTURES,
      {
        ...MOCK_TRANSACTIONS[0],
        id: 'lot-minimal-8',
        buyer_id: 'missing-buyer',
        buyer_name: undefined,
        crop: 'potato',
        sale_date: '',
        status: 'pending',
      },
    ]

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, ({ request }) => {
        seenAuthHeader = request.headers.get('Authorization')
        return HttpResponse.json(edgeTransactions)
      }),
      http.get(`${API_BASE_URL}${ENDPOINTS.inventory.lots}`, () => {
        inventoryLotsCalled = true
        return HttpResponse.json({ detail: 'Insufficient role' }, { status: 403 })
      }),
    )

    const { container } = renderLotsRoutes('/farmer/lots')

    expect(await screen.findByText('মোট ৮টি রেকর্ড (ব্যাকএন্ড পেজিনেশন অনুপস্থিত)')).toBeInTheDocument()
    expect(seenAuthHeader).toBe('Bearer mock-dev-access-token-farmer')
    expect(inventoryLotsCalled).toBe(false)

    for (const label of [
      'অপেক্ষমাণ',
      'নিশ্চিত',
      'ছাড়কৃত',
      'প্রত্যাখ্যাত',
      'অনিশ্চিত',
      'বিরোধপূর্ণ',
      'অজানা অবস্থা',
    ]) {
      const matches = screen.getAllByText(label)
      expect(matches.length).toBeGreaterThanOrEqual(1)
      const badge = matches[0].closest('.lot-status-badge')
      expect(badge).not.toBeNull()
      expect(badge?.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    }

    // Missing optional fields handled safely without fabrication
    expect(screen.getAllByText('potato').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText(MOCK_BUYERS[0].name).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('তথ্য পাওয়া যায়নি').length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText('+8801700000002')).not.toBeInTheDocument()

    // No invented pagination buttons
    expect(screen.queryByRole('button', { name: /next|previous|পরবর্তী|পূর্ববর্তী/i })).not.toBeInTheDocument()

    // Desktop table semantics & mobile card links contain zero nested interactive elements
    const table = container.querySelector('.lots-table-desktop table')
    expect(table).not.toBeNull()
    expect(table?.querySelectorAll('thead th[scope="col"]').length).toBe(8)

    const mobileCards = container.querySelectorAll('.lots-cards-mobile a.lot-mobile-card')
    expect(mobileCards.length).toBe(edgeTransactions.length)
    mobileCards.forEach((card) => {
      expect(card.querySelectorAll('a, button, input, select, textarea')).toHaveLength(0)
    })
  })

  it('renders all six statuses and fallback in English with icons when language is en', async () => {
    await i18n.changeLanguage('en')
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, () =>
        HttpResponse.json(ALL_STATUS_FIXTURES),
      ),
    )

    renderLotsRoutes('/farmer/lots')

    expect(await screen.findByText('7 total records (server pagination unavailable)')).toBeInTheDocument()

    for (const enLabel of [
      'Pending',
      'Confirmed',
      'Released',
      'Rejected',
      'Unconfirmed',
      'Disputed',
      'Unknown status',
    ]) {
      const badge = screen.getAllByText(enLabel)[0].closest('.lot-status-badge')
      expect(badge).not.toBeNull()
      expect(badge?.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    }
  })

  it('shows loading skeleton, empty state with sale CTA, error state, unexpected response, and retry', async () => {
    const user = userEvent.setup()
    let mode: 'empty' | 'error' | 'malformed' | 'success' = 'empty'

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, async () => {
        if (mode === 'empty') {
          await delay(40)
          return HttpResponse.json([])
        }
        if (mode === 'error') {
          return HttpResponse.json({ detail: 'Sensitive DB trace' }, { status: 500 })
        }
        if (mode === 'malformed') {
          return new HttpResponse('<html>502 Bad Gateway</html>', {
            status: 502,
            headers: { 'Content-Type': 'text/html' },
          })
        }
        return HttpResponse.json(MOCK_TRANSACTIONS)
      }),
    )

    const emptyView = renderLotsRoutes('/farmer/lots')
    const loadingText = await screen.findByText('আপনার লট ও বিক্রয়ের তালিকা লোড হচ্ছে…')
    expect(loadingText.closest('[aria-busy="true"]')).toBeInTheDocument()

    expect(
      await screen.findByRole('heading', { name: 'এখনো কোনো বিক্রয় বা লট রেকর্ড নেই' }),
    ).toBeInTheDocument()
    const saleLinks = screen.getAllByRole('link', { name: /নতুন বিক্রি জমা দিন/ })
    expect(saleLinks.length).toBeGreaterThanOrEqual(1)
    expect(saleLinks.every((link) => link.getAttribute('href') === '/farmer/sale')).toBe(true)
    emptyView.unmount()

    mode = 'malformed'
    const malformedView = renderLotsRoutes('/farmer/lots')
    const malformedAlert = await screen.findByRole('alert')
    expect(malformedAlert).toHaveTextContent('লটের তালিকা লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
    expect(malformedAlert).not.toHaveTextContent('502 Bad Gateway')
    malformedView.unmount()

    mode = 'error'
    renderLotsRoutes('/farmer/lots')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('লটের তালিকা লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
    expect(alert).not.toHaveTextContent('Sensitive DB trace')

    mode = 'success'
    await user.click(screen.getByRole('button', { name: /আবার চেষ্টা করুন/ }))
    expect(await screen.findByText('মোট ২টি রেকর্ড (ব্যাকএন্ড পেজিনেশন অনুপস্থিত)')).toBeInTheDocument()
  })

  it('handles 403 unauthorized API response and 401 session expiration cleanly in Lots', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, () =>
        HttpResponse.json({ detail: 'Forbidden role' }, { status: 403 }),
      ),
    )

    const forbiddenView = renderLotsRoutes('/farmer/lots')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('লটের তালিকা লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
    expect(alert).not.toHaveTextContent('Forbidden role')
    forbiddenView.unmount()

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, () =>
        HttpResponse.json({ detail: 'Unauthorized' }, { status: 401 }),
      ),
    )

    renderLotsRoutes('/farmer/lots')
    await waitFor(() => {
      expect(screen.getByText('Login page')).toBeInTheDocument()
    })
  })

  it('navigates from a lot row to /farmer/lots/:id through real AppRoutes and returns via back button', async () => {
    const user = userEvent.setup()
    renderRealApp('/farmer/lots')

    const table = await screen.findByRole('table')
    const firstRow = within(table).getAllByRole('row')[1]
    const detailLink = within(firstRow).getByRole('link', { name: 'বিস্তারিত দেখুন' })
    expect(detailLink).toHaveAttribute('href', `/farmer/lots/${MOCK_TRANSACTIONS[0].id}`)

    await user.click(detailLink)

    expect(await screen.findByRole('heading', { name: 'লট ও বিক্রয়ের বিস্তারিত তথ্য' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: MOCK_TRANSACTIONS[0].id })).toBeInTheDocument()
    expect(screen.getByText('২৫০.০০০ কেজি')).toBeInTheDocument()
    expect(await screen.findByText('বিক্রির তথ্য জমা দেওয়া হয়েছে')).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: /তালিকায় ফিরুন/ }))
    expect(await screen.findByRole('heading', { name: 'আপনার বিক্রির অবস্থা ও লট' })).toBeInTheDocument()
  })

  it('handles invalid lot ID, 404 not found, 403 unauthorized, and 401 session expiration in LotDetail', async () => {
    const apiSpy = vi.fn()
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, () => {
        apiSpy()
        return HttpResponse.json(MOCK_TRANSACTIONS)
      }),
    )

    const invalidView = renderLotsRoutes('/farmer/lots/bad!id')
    expect(await screen.findByRole('heading', { name: 'লট আইডি সঠিক নয়' })).toBeInTheDocument()
    expect(apiSpy).not.toHaveBeenCalled()
    invalidView.unmount()

    const notFoundView = renderLotsRoutes('/farmer/lots/missing-lot-999')
    expect(await screen.findByRole('heading', { name: 'লটটি পাওয়া যায়নি' })).toBeInTheDocument()
    notFoundView.unmount()

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, () =>
        HttpResponse.json({ detail: 'Forbidden' }, { status: 403 }),
      ),
    )
    const forbiddenView = renderLotsRoutes('/farmer/lots/txn-001')
    expect(await screen.findByRole('heading', { name: 'প্রবেশাধিকার নেই' })).toBeInTheDocument()
    forbiddenView.unmount()

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, () =>
        HttpResponse.json({ detail: 'Expired' }, { status: 401 }),
      ),
    )
    renderLotsRoutes('/farmer/lots/txn-001')
    await waitFor(() => {
      expect(screen.getByText('Login page')).toBeInTheDocument()
    })
  })
})
