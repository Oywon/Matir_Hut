import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../App'
import { clearAuthTokens, storeAuthTokens } from '../../api/client'
import { API_BASE_URL, ENDPOINTS } from '../../api/endpoints'
import type { Transaction } from '../../api/types'
import { apiClient } from '../../api/useApi'
import { AuthProvider } from '../../auth/AuthContext'
import i18n from '../../i18n'
import { MOCK_TRANSACTIONS } from '../../mocks/fixtures'
import { server } from '../../mocks/server'

function renderBuyerPendingApp(initialPath = '/buyer/pending') {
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

describe('Buyer Pending Lots page (/buyer/pending)', () => {
  beforeEach(async () => {
    vi.stubEnv('VITE_ENABLE_MOCK_AUTH', 'false')
    storeAuthTokens({ access_token: 'mock-dev-access-token-buyer' })
    await i18n.changeLanguage('bn')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('enforces auth and role boundaries via AppRoutes and handles 403/401 API responses', async () => {
    clearAuthTokens()
    const unauthView = renderBuyerPendingApp()
    expect(await screen.findByRole('heading', { name: 'আবার স্বাগতম' })).toBeInTheDocument()
    unauthView.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    const farmerView = renderBuyerPendingApp()
    expect(await screen.findByRole('heading', { name: 'প্রবেশাধিকার নেই' })).toBeInTheDocument()
    farmerView.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token-buyer' })
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, () =>
        HttpResponse.json({ detail: 'Forbidden buyer' }, { status: 403 }),
      ),
    )
    const forbiddenView = renderBuyerPendingApp()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('এই তালিকা দেখার অনুমতি আপনার অ্যাকাউন্টের নেই।')
    expect(alert).not.toHaveTextContent('Forbidden buyer')
    forbiddenView.unmount()

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, () =>
        HttpResponse.json({ detail: 'Token expired' }, { status: 401 }),
      ),
    )
    renderBuyerPendingApp()
    expect(await screen.findByRole('heading', { name: 'আবার স্বাগতম' })).toBeInTheDocument()
  })

  it('renders assigned pending lots with required fields, handles missing farmer_name, excludes other-buyer/non-pending lots, and never exposes phone numbers', async () => {
    const serverPayload = [
      {
        ...MOCK_TRANSACTIONS[0],
        id: 'txn-buyer-pending-1',
        buyer_id: 'usr-buyer-01',
        farmer_name: 'আব্দুল করিম',
        farmer_phone: '+8801799999999',
        status: 'pending',
      },
      {
        ...MOCK_TRANSACTIONS[0],
        id: 'txn-buyer-pending-2',
        buyer_id: 'usr-buyer-01',
        farmer_name: undefined,
        status: 'pending',
      },
      {
        ...MOCK_TRANSACTIONS[1],
        id: 'txn-already-confirmed',
        buyer_id: 'usr-buyer-01',
        status: 'confirmed',
      },
      {
        ...MOCK_TRANSACTIONS[0],
        id: 'txn-other-buyer',
        buyer_id: 'usr-buyer-999',
        farmer_name: 'অন্য ক্রেতার কৃষক',
        status: 'pending',
      },
    ]

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, () =>
        HttpResponse.json(serverPayload),
      ),
    )

    renderBuyerPendingApp()

    expect(await screen.findByText('অপেক্ষমাণ মোট ২টি লট')).toBeInTheDocument()
    expect(screen.getByText('txn-buyer-pending-1')).toBeInTheDocument()
    expect(screen.getByText('আব্দুল করিম')).toBeInTheDocument()
    expect(screen.getAllByText('২৫০.০০০ কেজি').length).toBe(2)
    expect(screen.getAllByText('৳ ৪৫.০০').length).toBe(2)
    expect(screen.getAllByText('১ ডিসে, ২০২৬').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('পেঁয়াজ').length).toBe(2)

    expect(screen.getByText('txn-buyer-pending-2')).toBeInTheDocument()
    expect(screen.getByText('কৃষকের নাম পাওয়া যায়নি')).toBeInTheDocument()

    expect(screen.queryByText('txn-already-confirmed')).not.toBeInTheDocument()
    expect(screen.queryByText('txn-other-buyer')).not.toBeInTheDocument()
    expect(screen.queryByText('অন্য ক্রেতার কৃষক')).not.toBeInTheDocument()
    expect(screen.queryByText('+8801799999999')).not.toBeInTheDocument()
    expect(screen.queryByText('+8801700000001')).not.toBeInTheDocument()
  })

  it('shows loading skeleton, initial network/500 error retry, empty state with inventory link, and English translations', async () => {
    const user = userEvent.setup()
    let mode: 'loading_then_network' | 'error_500' | 'empty' = 'loading_then_network'

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, async () => {
        if (mode === 'loading_then_network') {
          await delay(40)
          return HttpResponse.error()
        }
        if (mode === 'error_500') {
          return HttpResponse.json({ detail: 'Raw DB stack trace' }, { status: 500 })
        }
        return HttpResponse.json([])
      }),
    )

    const { unmount } = renderBuyerPendingApp()
    expect(await screen.findByText('অপেক্ষমাণ লটের তালিকা লোড হচ্ছে…')).toBeInTheDocument()

    const netAlert = await screen.findByRole('alert')
    expect(netAlert).toHaveTextContent('অপেক্ষমাণ লটের তালিকা লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')

    mode = 'error_500'
    await user.click(screen.getByRole('button', { name: /আবার চেষ্টা করুন/ }))
    const serverAlert = await screen.findByRole('alert')
    expect(serverAlert).toHaveTextContent('অপেক্ষমাণ লটের তালিকা লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
    expect(serverAlert).not.toHaveTextContent('Raw DB stack trace')

    mode = 'empty'
    await user.click(screen.getByRole('button', { name: /আবার চেষ্টা করুন/ }))
    expect(await screen.findByRole('heading', { name: 'নতুন কোনো অপেক্ষমাণ লট নেই' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /যাচাইকৃত মজুত দেখুন/ })).toHaveAttribute('href', '/buyer/lots')
    unmount()

    await i18n.changeLanguage('en')
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, () =>
        HttpResponse.json([MOCK_TRANSACTIONS[0]]),
      ),
    )
    renderBuyerPendingApp()
    expect(await screen.findByRole('heading', { name: 'Pending sale confirmations' })).toBeInTheDocument()
    expect(await screen.findByText('1 pending lots awaiting review')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument()
  })

  it('confirms a pending lot via confirmLot helper with exact { confirm: true } payload, individual loading state, duplicate lock, and error/conflict/network handling', async () => {
    const user = userEvent.setup()
    const confirmSpy = vi.spyOn(apiClient, 'confirmLot')
    const twoLots: Transaction[] = [
      { ...MOCK_TRANSACTIONS[0], id: 'txn-c1', status: 'pending', farmer_name: 'কৃষক এক' },
      { ...MOCK_TRANSACTIONS[0], id: 'txn-c2', status: 'pending', farmer_name: 'কৃষক দুই' },
    ]
    let currentLots = [...twoLots]
    let confirmMode: 'error' | 'network' | 'conflict' | 'success' = 'error'
    let postCount = 0
    let lastBody: unknown = null

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, () => HttpResponse.json(currentLots)),
      http.post(`${API_BASE_URL}/transactions/:transactionId/confirm`, async ({ params, request }) => {
        postCount += 1
        lastBody = await request.json()
        await delay(70)

        if (confirmMode === 'network') {
          return HttpResponse.error()
        }
        if (confirmMode === 'error') {
          return HttpResponse.json({ detail: 'Temporary failure' }, { status: 500 })
        }
        if (confirmMode === 'conflict') {
          currentLots = currentLots.filter((item) => item.id !== String(params.transactionId))
          return HttpResponse.json({ detail: 'Transaction is already confirmed' }, { status: 409 })
        }

        const updated = { ...twoLots[0], id: String(params.transactionId), status: 'confirmed' as const }
        currentLots = currentLots.filter((item) => item.id !== String(params.transactionId))
        return HttpResponse.json(updated)
      }),
    )

    renderBuyerPendingApp()
    expect(await screen.findByText('অপেক্ষমাণ মোট ২টি লট')).toBeInTheDocument()

    const firstCard = screen.getByText('txn-c1').closest('li')!
    const confirmBtn1 = within(firstCard).getByRole('button', { name: 'নিশ্চিত করুন' })

    // Server 500 error preserves lot in list
    await user.click(confirmBtn1)
    expect(await screen.findByRole('alert')).toHaveTextContent('লেনদেন নিশ্চিত করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
    expect(screen.getByText('txn-c1')).toBeInTheDocument()
    expect(screen.getByText('txn-c2')).toBeInTheDocument()

    // Network error keeps lot and provides retry/refresh support
    confirmMode = 'network'
    await user.click(within(firstCard).getByRole('button', { name: 'নিশ্চিত করুন' }))
    const netAlert = await screen.findByRole('alert')
    expect(netAlert).toHaveTextContent('সার্ভারের সঙ্গে সংযোগ পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
    expect(within(netAlert).getByRole('button', { name: /তালিকা রিফ্রেশ করুন/ })).toBeInTheDocument()
    expect(screen.getByText('txn-c1')).toBeInTheDocument()

    // Success on double-click: confirmLot called once with ID, individual loading text, conflicting actions disabled, then removed on refresh
    confirmMode = 'success'
    postCount = 0
    confirmSpy.mockClear()
    await user.dblClick(within(firstCard).getByRole('button', { name: 'নিশ্চিত করুন' }))

    expect(await within(firstCard).findByRole('button', { name: 'নিশ্চিত হচ্ছে…' })).toBeDisabled()
    expect(within(firstCard).getByRole('button', { name: 'বাতিল করুন' })).toBeDisabled()

    expect(
      await screen.findByText('লেনদেন সফলভাবে নিশ্চিত হয়েছে এবং যাচাইকৃত লট তৈরি হয়েছে।'),
    ).toBeInTheDocument()
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(confirmSpy).toHaveBeenCalledWith('txn-c1')
    expect(postCount).toBe(1)
    expect(lastBody).toEqual({ confirm: true })

    await waitFor(() => {
      expect(screen.queryByText('txn-c1')).not.toBeInTheDocument()
    })
    expect(screen.getByText('txn-c2')).toBeInTheDocument()

    // 409 Conflict on remaining lot shows stale message and refreshes list
    confirmMode = 'conflict'
    const secondCard = screen.getByText('txn-c2').closest('li')!
    await user.click(within(secondCard).getByRole('button', { name: 'নিশ্চিত করুন' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'এই লটটি ইতিমধ্যে পরিবর্তিত হয়েছে। তালিকাটি রিফ্রেশ করুন।',
    )
    await waitFor(() => {
      expect(screen.queryByText('txn-c2')).not.toBeInTheDocument()
    })
  })

  it('validates rejection modal, calls rejectLot with trimmed reason and { confirm: false, reason }, shows modal loading/error states, and removes rejected lot on success', async () => {
    const user = userEvent.setup()
    const rejectSpy = vi.spyOn(apiClient, 'rejectLot')
    let currentLots: Transaction[] = [{ ...MOCK_TRANSACTIONS[0], id: 'txn-r1', status: 'pending' }]
    let rejectMode: 'conflict' | 'forbidden' | 'validation' | 'server_error' | 'network' | 'success' =
      'conflict'
    let rejectPayload: unknown = null
    let postCount = 0

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, () => HttpResponse.json(currentLots)),
      http.post(`${API_BASE_URL}/transactions/:transactionId/confirm`, async ({ params, request }) => {
        postCount += 1
        rejectPayload = await request.json()
        await delay(80)

        if (rejectMode === 'network') {
          return HttpResponse.error()
        }
        if (rejectMode === 'validation') {
          return HttpResponse.json({ detail: 'Reason must not be blank' }, { status: 422 })
        }
        if (rejectMode === 'server_error') {
          return HttpResponse.json({ detail: 'Internal postgres crash' }, { status: 500 })
        }
        if (rejectMode === 'conflict') {
          return HttpResponse.json({ detail: 'Already processed' }, { status: 409 })
        }
        if (rejectMode === 'forbidden') {
          return HttpResponse.json({ detail: 'Another buyer owns this lot' }, { status: 403 })
        }
        currentLots = []
        return HttpResponse.json({
          ...MOCK_TRANSACTIONS[0],
          id: String(params.transactionId),
          status: 'disputed',
        })
      }),
    )

    renderBuyerPendingApp()
    const rejectBtn = await screen.findByRole('button', { name: 'বাতিল করুন' })
    await user.click(rejectBtn)

    const dialog = screen.getByRole('dialog', { name: 'লট বাতিল করুন' })
    const textarea = within(dialog).getByLabelText(/বাতিলের কারণ/)
    expect(textarea).toHaveFocus()

    // Empty and whitespace-only rejected without API request
    await user.click(within(dialog).getByRole('button', { name: 'বাতিল জমা দিন' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('অনুগ্রহ করে বাতিলের একটি স্পষ্ট কারণ লিখুন।')
    expect(postCount).toBe(0)

    await user.type(textarea, '    ')
    await user.click(within(dialog).getByRole('button', { name: 'বাতিল জমা দিন' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('অনুগ্রহ করে বাতিলের একটি স্পষ্ট কারণ লিখুন।')
    expect(postCount).toBe(0)

    // Over 2000-char limit rejected
    await user.clear(textarea)
    await user.click(textarea)
    await user.paste('খ'.repeat(2005))
    await user.click(within(dialog).getByRole('button', { name: 'বাতিল জমা দিন' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('বাতিলের কারণ সর্বোচ্চ ২০০০ অক্ষরের মধ্যে হতে হবে।')
    expect(postCount).toBe(0)

    // Cancel button ("ফিরে যান") closes and restores focus cleanly
    await user.click(within(dialog).getByRole('button', { name: 'ফিরে যান' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(rejectBtn).toHaveFocus()

    // Close icon button ("বন্ধ করুন" / ×) closes and restores focus cleanly
    await user.click(rejectBtn)
    const dialogCloseTest = screen.getByRole('dialog', { name: 'লট বাতিল করুন' })
    await user.click(within(dialogCloseTest).getByRole('button', { name: 'বন্ধ করুন' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(rejectBtn).toHaveFocus()

    // Escape closes and restores focus cleanly
    await user.click(rejectBtn)
    expect(screen.getByRole('dialog', { name: 'লট বাতিল করুন' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(rejectBtn).toHaveFocus()

    // Re-open, type valid reason with extra spaces, test 409, 403, 422, 500 & network error preserving input
    await user.click(rejectBtn)
    const dialog2 = screen.getByRole('dialog', { name: 'লট বাতিল করুন' })
    const textarea2 = within(dialog2).getByLabelText(/বাতিলের কারণ/)
    const reasonText = 'ওজন কম পাওয়া গেছে।'
    await user.type(textarea2, `  ${reasonText}  `)

    await user.click(within(dialog2).getByRole('button', { name: 'বাতিল জমা দিন' }))
    expect(await within(dialog2).findByRole('alert')).toHaveTextContent(
      'এই লটটি ইতিমধ্যে পরিবর্তিত হয়েছে। তালিকাটি রিফ্রেশ করুন।',
    )
    expect(textarea2).toHaveValue(`  ${reasonText}  `)

    rejectMode = 'forbidden'
    await user.click(within(dialog2).getByRole('button', { name: 'বাতিল জমা দিন' }))
    expect(await within(dialog2).findByRole('alert')).toHaveTextContent(
      'এই লটটির ওপর কার্যক্রম চালানোর অনুমতি আপনার অ্যাকাউন্টের নেই।',
    )
    expect(textarea2).toHaveValue(`  ${reasonText}  `)

    rejectMode = 'validation'
    await user.click(within(dialog2).getByRole('button', { name: 'বাতিল জমা দিন' }))
    expect(await within(dialog2).findByRole('alert')).toHaveTextContent(
      'বাতিলের কারণটি সঠিক ফরম্যাটে দিন ও আবার চেষ্টা করুন।',
    )
    expect(textarea2).toHaveValue(`  ${reasonText}  `)

    rejectMode = 'server_error'
    await user.click(within(dialog2).getByRole('button', { name: 'বাতিল জমা দিন' }))
    const rejectServerAlert = await within(dialog2).findByRole('alert')
    expect(rejectServerAlert).toHaveTextContent(
      'লট বাতিল জমা দেওয়া যায়নি। আপনার লেখা সংরক্ষিত আছে—আবার চেষ্টা করুন।',
    )
    expect(rejectServerAlert).not.toHaveTextContent('Internal postgres crash')
    expect(textarea2).toHaveValue(`  ${reasonText}  `)

    rejectMode = 'network'
    await user.click(within(dialog2).getByRole('button', { name: 'বাতিল জমা দিন' }))
    expect(await within(dialog2).findByRole('alert')).toHaveTextContent(
      'সার্ভারের সঙ্গে সংযোগ পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
    )
    expect(textarea2).toHaveValue(`  ${reasonText}  `)

    // Successful reject with loading/disabled modal controls & double-click protection -> trimmed payload & removes lot
    rejectMode = 'success'
    postCount = 0
    rejectSpy.mockClear()
    await user.dblClick(within(dialog2).getByRole('button', { name: 'বাতিল জমা দিন' }))

    expect(await within(dialog2).findByRole('button', { name: 'বাতিল জমা হচ্ছে…' })).toBeDisabled()
    expect(within(dialog2).getByRole('button', { name: 'ফিরে যান' })).toBeDisabled()
    expect(within(dialog2).getByRole('button', { name: 'বন্ধ করুন' })).toBeDisabled()

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(rejectSpy).toHaveBeenCalledTimes(1)
    expect(rejectSpy).toHaveBeenCalledWith('txn-r1', { reason: reasonText })
    expect(postCount).toBe(1)
    expect(rejectPayload).toEqual({ confirm: false, reason: reasonText })
    expect(await screen.findByText('লটটি বাতিল ও বিরোধপূর্ণ হিসেবে নথিভুক্ত হয়েছে।')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'নতুন কোনো অপেক্ষমাণ লট নেই' })).toBeInTheDocument()
  })
})
