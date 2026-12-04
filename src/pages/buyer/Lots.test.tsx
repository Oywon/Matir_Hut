import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../App'
import { clearAuthTokens, storeAuthTokens } from '../../api/client'
import { API_BASE_URL, ENDPOINTS } from '../../api/endpoints'
import type { Lot, Transaction } from '../../api/types'
import { AuthProvider } from '../../auth/AuthContext'
import i18n from '../../i18n'
import { MOCK_LOTS, MOCK_TRANSACTIONS } from '../../mocks/fixtures'
import { server } from '../../mocks/server'

const apiUrl = (path: string) => `${API_BASE_URL}${path}`

function renderBuyerApp(initialPath = '/buyer/lots') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('Buyer Lots & Navigation (Phase 7.3)', () => {
  beforeEach(async () => {
    vi.stubEnv('VITE_ENABLE_MOCK_AUTH', 'false')
    storeAuthTokens({ access_token: 'mock-dev-access-token-buyer' })
    await i18n.changeLanguage('bn')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('enforces auth, buyer-only role navigation, and route protection across /buyer/lots*', async () => {
    clearAuthTokens()
    const unauthView = renderBuyerApp('/buyer/lots')
    expect(await screen.findByRole('heading', { name: 'আবার স্বাগতম' })).toBeInTheDocument()
    unauthView.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    const farmerDeniedView = renderBuyerApp('/buyer/lots')
    expect(await screen.findByRole('heading', { name: 'প্রবেশাধিকার নেই' })).toBeInTheDocument()
    farmerDeniedView.unmount()

    const farmerHomeView = renderBuyerApp('/farmer/price')
    const nav = await screen.findByRole('navigation', { name: 'Primary navigation' })
    expect(within(nav).queryByRole('link', { name: 'মজুত ও লট' })).not.toBeInTheDocument()
    farmerHomeView.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token-buyer' })
    renderBuyerApp('/buyer/lots')
    expect(await screen.findByRole('heading', { name: 'যাচাইকৃত মজুত ও লট' })).toBeInTheDocument()
    const buyerNav = screen.getByRole('navigation', { name: 'Primary navigation' })
    expect(within(buyerNav).getByRole('link', { name: 'মজুত ও লট' })).toHaveAttribute(
      'href',
      '/buyer/lots',
    )
    expect(screen.queryByText(/DEMO DATA/i)).not.toBeInTheDocument()
  })

  it('renders verified lots, optional farmer names without phone PII, unavailable fallbacks, and handles empty/error/403 states', async () => {
    const partialTxns: Transaction[] = [
      { ...MOCK_TRANSACTIONS[1], id: 'txn-002', farmer_name: 'মোঃ করিম মিয়া' },
      { ...MOCK_TRANSACTIONS[0], id: 'txn-003', farmer_name: undefined },
    ]
    const lotsPayload: Lot[] = [
      { ...MOCK_LOTS[0], id: 'lot-owned-declared', transaction_id: 'txn-002', buyer_id: 'usr-buyer-01' },
      {
        ...MOCK_LOTS[1],
        id: 'lot-owned-nofarmer',
        transaction_id: 'txn-003',
        buyer_id: 'usr-buyer-01',
      },
      { ...MOCK_LOTS[0], id: 'lot-foreign', buyer_id: 'usr-buyer-other' },
    ]

    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () => HttpResponse.json(lotsPayload)),
      http.get(apiUrl(ENDPOINTS.transactions.list), () => HttpResponse.json(partialTxns)),
    )

    const lotsView = renderBuyerApp('/buyer/lots')
    expect((await screen.findAllByText('lot-owned-declared')).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('lot-owned-nofarmer').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('lot-foreign')).not.toBeInTheDocument()
    expect(screen.getByText('মোঃ করিম মিয়া')).toBeInTheDocument()
    expect(screen.getAllByText('তথ্য পাওয়া যায়নি').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText(/\+88017/)).not.toBeInTheDocument()
    lotsView.unmount()

    // Empty state
    server.use(http.get(apiUrl(ENDPOINTS.inventory.lots), () => HttpResponse.json([])))
    const emptyView = renderBuyerApp('/buyer/lots')
    expect(
      await screen.findByRole('heading', { name: 'এখনো কোনো যাচাইকৃত মজুত লট নেই' }),
    ).toBeInTheDocument()
    expect(
      screen
        .getAllByRole('link', { name: /অপেক্ষমাণ নিশ্চিতকরণ/ })
        .some((el) => el.getAttribute('href') === '/buyer/pending'),
    ).toBe(true)
    emptyView.unmount()

    // 403 error state
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () =>
        HttpResponse.json({ detail: 'Insufficient role' }, { status: 403 }),
      ),
    )
    const deniedView = renderBuyerApp('/buyer/lots')
    expect(
      await screen.findByText('ক্রেতার মজুত ও লটের তালিকা দেখার অনুমতি আপনার অ্যাকাউন্টের নেই।'),
    ).toBeInTheDocument()
    deniedView.unmount()

    // Network error + retry recovery
    let attempt = 0
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () => {
        attempt += 1
        if (attempt === 1) {
          return HttpResponse.error()
        }
        return HttpResponse.json([MOCK_LOTS[0]])
      }),
    )
    const user = userEvent.setup()
    renderBuyerApp('/buyer/lots')
    expect(await screen.findByRole('heading', { name: 'তথ্য লোড করা যায়নি' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /আবার চেষ্টা করুন/ }))
    expect((await screen.findAllByText('lot-001')).length).toBeGreaterThanOrEqual(1)
  })

  it('shows lifecycle-gated actions accurately and hides unavailable actions or dead details buttons', async () => {
    const lifecycleLots: Lot[] = [
      {
        id: 'lot-undeclared',
        transaction_id: 'txn-10',
        buyer_id: 'usr-buyer-01',
        crop: 'onion',
        original_quantity_kg: '200.000',
        remaining_quantity_kg: '200.000',
        purpose: null,
        storage_location: null,
        expected_release_date: null,
        created_at: '2026-12-01T08:00:00Z',
      },
      {
        id: 'lot-ready',
        transaction_id: 'txn-11',
        buyer_id: 'usr-buyer-01',
        crop: 'onion',
        original_quantity_kg: '300.000',
        remaining_quantity_kg: '300.000',
        purpose: 'wholesale',
        storage_location: 'ফরিদপুর গুদাম-১',
        expected_release_date: '2027-01-10T00:00:00Z',
        created_at: '2026-12-01T08:30:00Z',
      },
      {
        id: 'lot-partial',
        transaction_id: 'txn-12',
        buyer_id: 'usr-buyer-01',
        crop: 'onion',
        original_quantity_kg: '400.000',
        remaining_quantity_kg: '150.000',
        purpose: 'storage',
        storage_location: 'কানাইপুর শেড-৪',
        expected_release_date: '2027-01-20T00:00:00Z',
        created_at: '2026-12-01T09:00:00Z',
      },
      {
        id: 'lot-zero',
        transaction_id: 'txn-13',
        buyer_id: 'usr-buyer-01',
        crop: 'onion',
        original_quantity_kg: '100.000',
        remaining_quantity_kg: '0.000',
        purpose: 'resale',
        storage_location: 'সদর বাজার',
        expected_release_date: '2027-01-05T00:00:00Z',
        created_at: '2026-12-01T09:30:00Z',
      },
      {
        id: 'bad!id',
        transaction_id: 'txn-14',
        buyer_id: 'usr-buyer-01',
        crop: 'onion',
        original_quantity_kg: '50.000',
        remaining_quantity_kg: '50.000',
        purpose: null,
        storage_location: null,
        expected_release_date: null,
        created_at: '2026-12-01T10:00:00Z',
      },
    ]

    server.use(http.get(apiUrl(ENDPOINTS.inventory.lots), () => HttpResponse.json(lifecycleLots)))

    renderBuyerApp('/buyer/lots')
    const undeclaredMatches = await screen.findAllByText('lot-undeclared')
    expect(undeclaredMatches.length).toBeGreaterThanOrEqual(1)

    const undeclaredCard = undeclaredMatches[0].closest('li') as HTMLElement
    expect(
      within(undeclaredCard).getByRole('link', { name: /মজুতের ঘোষণা দিন/ }),
    ).toHaveAttribute('href', '/buyer/lots/lot-undeclared/declare-stock')
    expect(within(undeclaredCard).queryByRole('link', { name: /মজুত ছাড়/ })).not.toBeInTheDocument()

    const readyCard = screen.getAllByText('lot-ready')[0].closest('li') as HTMLElement
    expect(within(readyCard).getAllByText('ছাড়যোগ্য').length).toBeGreaterThanOrEqual(1)
    expect(within(readyCard).getByRole('link', { name: /মজুত ছাড়/ })).toHaveAttribute(
      'href',
      '/buyer/lots/lot-ready/release',
    )
    expect(within(readyCard).queryByRole('link', { name: /মজুতের ঘোষণা দিন/ })).not.toBeInTheDocument()

    const partialCard = screen.getAllByText('lot-partial')[0].closest('li') as HTMLElement
    expect(within(partialCard).getAllByText('আংশিক ছাড়কৃত').length).toBeGreaterThanOrEqual(1)
    expect(within(partialCard).getByRole('link', { name: /মজুত ছাড়/ })).toHaveAttribute(
      'href',
      '/buyer/lots/lot-partial/release',
    )

    const zeroCard = screen.getAllByText('lot-zero')[0].closest('li') as HTMLElement
    expect(within(zeroCard).getAllByText('সম্পূর্ণ ছাড়কৃত').length).toBeGreaterThanOrEqual(1)
    expect(within(zeroCard).getByText('০.০০০ কেজি')).toBeInTheDocument()
    expect(within(zeroCard).queryByRole('link', { name: /মজুতের ঘোষণা দিন/ })).not.toBeInTheDocument()
    expect(within(zeroCard).queryByRole('link', { name: /মজুত ছাড়/ })).not.toBeInTheDocument()

    const invalidCard = screen.getAllByText('bad!id')[0].closest('li') as HTMLElement
    expect(
      within(invalidCard).getByText(/এই লট আইডির ফরম্যাট সঠিক নয়/),
    ).toBeInTheDocument()
    expect(within(invalidCard).queryByRole('link')).not.toBeInTheDocument()

    // No dead details link anywhere
    expect(screen.queryByRole('link', { name: /বিস্তারিত দেখুন/ })).not.toBeInTheDocument()
  })

  it('navigates between /buyer/lots, /buyer/lots/:id/declare-stock, and /buyer/lots/:id/release via AppRoutes', async () => {
    const user = userEvent.setup()
    renderBuyerApp('/buyer/lots')

    const declareLink = await screen.findByRole('link', { name: /মজুতের ঘোষণা দিন/ })
    await user.click(declareLink)
    expect(
      await screen.findByRole('heading', { name: 'মজুতের উদ্দেশ্য ও সংরক্ষণ ঘোষণা' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: /মজুত তালিকায় ফিরুন/ }))
    expect(await screen.findByRole('heading', { name: 'যাচাইকৃত মজুত ও লট' })).toBeInTheDocument()

    const releaseLink = await screen.findByRole('link', { name: /মজুত ছাড়/ })
    await user.click(releaseLink)
    expect(
      await screen.findByRole('heading', { name: 'মজুত ছাড় নথিভুক্ত করুন' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: /মজুত তালিকায় ফিরুন/ }))
    expect(await screen.findByRole('heading', { name: 'যাচাইকৃত মজুত ও লট' })).toBeInTheDocument()
  })

  it('renders cleanly in English when language is switched to en', async () => {
    await i18n.changeLanguage('en')
    renderBuyerApp('/buyer/lots')

    expect(
      await screen.findByRole('heading', { name: 'Verified inventory lots' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('Total 2 verified inventory lots')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Declare stock/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Record release/ })).toBeInTheDocument()
  })

  it('shows loading skeleton, handles 500 and unexpected API responses safely, and degrades cleanly if transactions fail', async () => {
    let attempt = 0
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), async () => {
        attempt += 1
        await delay(80)
        if (attempt === 1) {
          return HttpResponse.json({ unexpected: 'not-an-array' })
        }
        return HttpResponse.json([MOCK_LOTS[0]])
      }),
      http.get(apiUrl(ENDPOINTS.transactions.list), () => HttpResponse.json({ bad: true })),
    )

    const user = userEvent.setup()
    renderBuyerApp('/buyer/lots')

    // Loading state visible first
    expect(
      await screen.findByText('আপনার যাচাইকৃত মজুত ও লটের তালিকা লোড হচ্ছে…'),
    ).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true')

    // Unexpected response maps to retryable Bangla error without crashing
    expect(await screen.findByRole('heading', { name: 'তথ্য লোড করা যায়নি' })).toBeInTheDocument()

    // Retry recovers and still renders verified inventory lots even though transactions payload failed
    await user.click(screen.getByRole('button', { name: /আবার চেষ্টা করুন/ }))
    expect((await screen.findAllByText('lot-001')).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('তথ্য পাওয়া যায়নি').length).toBeGreaterThanOrEqual(1)

    // Explicit 500 server error state
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () =>
        HttpResponse.json({ detail: 'Server failure' }, { status: 500 }),
      ),
    )
    const serverErrView = renderBuyerApp('/buyer/lots')
    expect(await screen.findByRole('heading', { name: 'তথ্য লোড করা যায়নি' })).toBeInTheDocument()
    serverErrView.unmount()
  })
})
