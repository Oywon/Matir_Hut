import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../App'
import { clearAuthTokens, storeAuthTokens } from '../../api/client'
import { API_BASE_URL, ENDPOINTS } from '../../api/endpoints'
import type { LotEvent, Transaction } from '../../api/types'
import { AuthProvider } from '../../auth/AuthContext'
import { ProtectedRoute } from '../../auth/ProtectedRoute'
import i18n from '../../i18n'
import { MOCK_TRANSACTION_EVENTS, MOCK_TRANSACTIONS } from '../../mocks/fixtures'
import { server } from '../../mocks/server'
import { LotDetail } from './LotDetail'

function renderLotDetail(lotId = 'txn-001') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[`/farmer/lots/${lotId}`]}>
          <Routes>
            <Route path="/login" element={<div>Login page</div>} />
            <Route path="/farmer/lots" element={<div>Farmer lots list</div>} />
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

function renderRealLotDetailApp(lotId = 'txn-001') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[`/farmer/lots/${lotId}`]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('LotDetail timeline & dispute flow (Phase 5.2 / 5.4)', () => {
  beforeEach(async () => {
    vi.stubEnv('VITE_ENABLE_MOCK_AUTH', 'false')
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    await i18n.changeLanguage('bn')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('enforces auth and role boundaries through real AppRoutes for /farmer/lots/:id', async () => {
    clearAuthTokens()
    const unauthView = renderRealLotDetailApp('txn-001')
    expect(await screen.findByRole('heading', { name: 'আবার স্বাগতম' })).toBeInTheDocument()
    unauthView.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token-buyer' })
    const wrongRoleView = renderRealLotDetailApp('txn-001')
    expect(await screen.findByRole('heading', { name: 'প্রবেশাধিকার নেই' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'বিরোধ জানান' })).not.toBeInTheDocument()
    wrongRoleView.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    renderRealLotDetailApp('txn-001')
    expect(await screen.findByRole('heading', { name: 'লট ও বিক্রয়ের বিস্তারিত তথ্য' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'বিরোধ জানান' })).toBeInTheDocument()
    expect(await screen.findByText('বিক্রির তথ্য জমা দেওয়া হয়েছে')).toBeInTheDocument()
  })

  it('shows dispute action only for eligible pending farmer-owned lots and hides it for ineligible statuses or non-owners', async () => {
    const mixedLots: Transaction[] = [
      { ...MOCK_TRANSACTIONS[0], id: 'lot-pending', status: 'pending', farmer_id: 'usr-farmer-01' },
      { ...MOCK_TRANSACTIONS[1], id: 'lot-confirmed', status: 'confirmed', farmer_id: 'usr-farmer-01' },
      { ...MOCK_TRANSACTIONS[0], id: 'lot-disputed', status: 'disputed', farmer_id: 'usr-farmer-01' },
      { ...MOCK_TRANSACTIONS[0], id: 'lot-released', status: 'released', farmer_id: 'usr-farmer-01' },
      { ...MOCK_TRANSACTIONS[0], id: 'lot-unconfirmed', status: 'unconfirmed', farmer_id: 'usr-farmer-01' },
      { ...MOCK_TRANSACTIONS[0], id: 'lot-other-owner', status: 'pending', farmer_id: 'usr-farmer-999' },
    ]

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, () => HttpResponse.json(mixedLots)),
    )

    const eligibleView = renderLotDetail('lot-pending')
    expect(await screen.findByRole('button', { name: 'বিরোধ জানান' })).toBeInTheDocument()
    eligibleView.unmount()

    const disputedView = renderLotDetail('lot-disputed')
    expect(await screen.findByRole('heading', { name: 'lot-disputed' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'বিরোধ জানান' })).not.toBeInTheDocument()
    expect(
      screen.getByText('এই লটটি ইতিমধ্যেই বিরোধপূর্ণ অবস্থায় রয়েছে; নতুন করে বিরোধ জানানো যাবে না।'),
    ).toBeInTheDocument()
    disputedView.unmount()

    for (const ineligibleId of ['lot-confirmed', 'lot-released', 'lot-unconfirmed', 'lot-other-owner']) {
      const view = renderLotDetail(ineligibleId)
      expect(await screen.findByRole('heading', { name: ineligibleId })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'বিরোধ জানান' })).not.toBeInTheDocument()
      expect(
        screen.getByText('শুধুমাত্র অপেক্ষমাণ অবস্থায় থাকা নিজের বিক্রয় লটেই বিরোধ জানানো যায়।'),
      ).toBeInTheDocument()
      view.unmount()
    }
  })

  it('validates empty, whitespace-only, and over-limit dispute reasons, renders no fake file upload, and handles Cancel/Close/Escape focus', async () => {
    const user = userEvent.setup()
    const disputeSpy = vi.fn()

    server.use(
      http.post(`${API_BASE_URL}/transactions/:transactionId/confirm`, () => {
        disputeSpy()
        return HttpResponse.json({ detail: 'Should not be called' }, { status: 500 })
      }),
    )

    renderLotDetail('txn-001')
    const triggerButton = await screen.findByRole('button', { name: 'বিরোধ জানান' })
    await user.click(triggerButton)

    const dialog = screen.getByRole('dialog', { name: 'বিরোধ জানান' })
    const textarea = within(dialog).getByLabelText(/বিরোধের কারণ/)
    expect(textarea).toHaveFocus()
    expect(dialog.querySelector('input[type="file"]')).toBeNull()
    expect(within(dialog).getByText(/ছবি বা ফাইল সংযুক্তির সুবিধা উপলব্ধ নয়/)).toBeInTheDocument()

    // Empty submit
    await user.click(within(dialog).getByRole('button', { name: 'বিরোধ জমা দিন' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('অনুগ্রহ করে বিরোধের একটি স্পষ্ট কারণ লিখুন।')
    expect(disputeSpy).not.toHaveBeenCalled()

    // Whitespace-only submit
    await user.type(textarea, '     ')
    await user.click(within(dialog).getByRole('button', { name: 'বিরোধ জমা দিন' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('অনুগ্রহ করে বিরোধের একটি স্পষ্ট কারণ লিখুন।')
    expect(disputeSpy).not.toHaveBeenCalled()

    // Over 2000-character limit
    await user.clear(textarea)
    await user.click(textarea)
    await user.paste('ক'.repeat(2005))
    await user.click(within(dialog).getByRole('button', { name: 'বিরোধ জমা দিন' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('বিরোধের কারণ সর্বোচ্চ ২০০০ অক্ষরের মধ্যে হতে হবে।')
    expect(disputeSpy).not.toHaveBeenCalled()

    // Cancel closes modal and restores trigger focus
    await user.click(within(dialog).getByRole('button', { name: 'বাতিল করুন' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(triggerButton).toHaveFocus()

    // Close icon button closes modal and restores trigger focus
    await user.click(triggerButton)
    const dialogAgain = screen.getByRole('dialog', { name: 'বিরোধ জানান' })
    await user.click(within(dialogAgain).getByRole('button', { name: 'বন্ধ করুন' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(triggerButton).toHaveFocus()

    // Escape closes modal and restores trigger focus
    await user.click(triggerButton)
    expect(screen.getByRole('dialog', { name: 'বিরোধ জানান' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(triggerButton).toHaveFocus()
  })

  it('handles network, 422, 409, unexpected, 500, and 403 dispute errors while preserving input, prevents duplicate submit, and refreshes lot + timeline on retry', async () => {
    const user = userEvent.setup()
    let lotStatus: 'pending' | 'disputed' = 'pending'
    let currentEvents: LotEvent[] = [...MOCK_TRANSACTION_EVENTS['txn-001']]
    let mode: 'network' | 'validation' | 'conflict' | 'unexpected' | 'server_error' | 'forbidden' | 'success' =
      'network'
    let postCount = 0
    let seenPayload: { confirm?: boolean; reason?: string } | null = null

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.transactions.list}`, () =>
        HttpResponse.json([{ ...MOCK_TRANSACTIONS[0], status: lotStatus }]),
      ),
      http.get(`${API_BASE_URL}/transactions/:transactionId/history`, () =>
        HttpResponse.json({ events: currentEvents, chain_valid: true }),
      ),
      http.post(`${API_BASE_URL}/transactions/:transactionId/confirm`, async ({ request }) => {
        postCount += 1
        const body = (await request.json()) as { confirm?: boolean; reason?: string }
        seenPayload = body
        await delay(50)

        if (mode === 'network') {
          return HttpResponse.error()
        }
        if (mode === 'validation') {
          return HttpResponse.json({ detail: 'Reason validation failed' }, { status: 422 })
        }
        if (mode === 'conflict') {
          return HttpResponse.json({ detail: 'Transaction is already disputed' }, { status: 409 })
        }
        if (mode === 'unexpected') {
          return HttpResponse.json({ ok: true })
        }
        if (mode === 'server_error') {
          return HttpResponse.json({ detail: 'Traceback raw postgres failure' }, { status: 500 })
        }
        if (mode === 'forbidden') {
          return HttpResponse.json({ detail: 'Insufficient role' }, { status: 403 })
        }

        lotStatus = 'disputed'
        currentEvents = [
          ...currentEvents,
          {
            id: 'txn-evt-dispute-new',
            entity_type: 'transaction',
            entity_id: 'txn-001',
            actor_id: 'usr-farmer-01',
            event_type: 'buyer_disputed',
            previous_status: 'pending',
            new_status: 'disputed',
            payload_json: JSON.stringify({ status: 'disputed' }),
            occurred_at: '2026-12-03T10:15:00Z',
            previous_hash: 'mocktxnhash001',
            event_hash: 'mocktxnhash002',
          },
        ]
        return HttpResponse.json({
          ...MOCK_TRANSACTIONS[0],
          status: 'disputed',
          notes: body.reason,
        })
      }),
    )

    renderLotDetail('txn-001')

    await user.click(await screen.findByRole('button', { name: 'বিরোধ জানান' }))
    const dialog = screen.getByRole('dialog', { name: 'বিরোধ জানান' })
    const textarea = within(dialog).getByLabelText(/বিরোধের কারণ/)
    const reasonText = 'ওজন রসিদে ২৫০ কেজি নয়, ২৩০ কেজি ছিল।'
    await user.type(textarea, `  ${reasonText}  `)

    // Network error preserves typed reason
    await user.click(within(dialog).getByRole('button', { name: 'বিরোধ জমা দিন' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('সার্ভারের সঙ্গে সংযোগ পাওয়া যায়নি')
    expect(textarea).toHaveValue(`  ${reasonText}  `)

    // 422 backend validation error preserves reason
    mode = 'validation'
    await user.click(within(dialog).getByRole('button', { name: 'বিরোধ জমা দিন' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('বিরোধের কারণটি সঠিক ফরম্যাটে দিন')

    // 409 conflict error preserves reason
    mode = 'conflict'
    await user.click(within(dialog).getByRole('button', { name: 'বিরোধ জমা দিন' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('অবস্থা পরিবর্তিত হওয়ায়')

    // Unexpected response (missing Transaction.status) does not fake success
    mode = 'unexpected'
    await user.click(within(dialog).getByRole('button', { name: 'বিরোধ জমা দিন' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('বিরোধ জমা দেওয়া যায়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।')
    expect(screen.getByRole('dialog', { name: 'বিরোধ জানান' })).toBeInTheDocument()

    // Server 500 error never exposes traceback
    mode = 'server_error'
    await user.click(within(dialog).getByRole('button', { name: 'বিরোধ জমা দিন' }))
    const alert500 = await within(dialog).findByRole('alert')
    expect(alert500).toHaveTextContent('বিরোধ জমা দেওয়া যায়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।')
    expect(alert500).not.toHaveTextContent('Traceback')

    // 403 Unauthorized preserves reason & surfaces localized authorization failure
    mode = 'forbidden'
    await user.click(within(dialog).getByRole('button', { name: 'বিরোধ জমা দিন' }))
    const alert403 = await within(dialog).findByRole('alert')
    expect(alert403).toHaveTextContent('আপনার অ্যাকাউন্টে এই লেনদেনের ওপর বিরোধ জমা দেওয়ার অনুমতি নেই।')
    expect(textarea).toHaveValue(`  ${reasonText}  `)

    // Successful submit with double-click duplicate protection and exact trimmed payload
    mode = 'success'
    postCount = 0
    seenPayload = null
    const submitButton = within(dialog).getByRole('button', { name: 'বিরোধ জমা দিন' })
    await user.dblClick(submitButton)

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(postCount).toBe(1)
    expect(seenPayload).toEqual({ confirm: false, reason: reasonText })

    expect(
      await screen.findByText('বিরোধের তথ্য সফলভাবে জমা হয়েছে এবং লটের তথ্য হালনাগাদ করা হয়েছে।'),
    ).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'বিরোধ জানান' })).not.toBeInTheDocument()
    })
    expect(await screen.findByText('বিরোধ নথিভুক্ত হয়েছে')).toBeInTheDocument()
    expect(screen.getAllByText('বিরোধপূর্ণ').length).toBeGreaterThanOrEqual(2)
  })

  it('handles timeline API errors safely inside LotDetail and retries successfully', async () => {
    const user = userEvent.setup()
    let failHistory = true

    server.use(
      http.get(`${API_BASE_URL}/transactions/:transactionId/history`, () => {
        if (failHistory) {
          return HttpResponse.json({ detail: 'Raw audit DB trace' }, { status: 500 })
        }
        return HttpResponse.json({
          events: MOCK_TRANSACTION_EVENTS['txn-001'],
          chain_valid: true,
        })
      }),
    )

    renderLotDetail('txn-001')

    const timelineAlert = await screen.findByRole('alert')
    expect(timelineAlert).toHaveTextContent('টাইমলাইন লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
    expect(timelineAlert).not.toHaveTextContent('Raw audit DB trace')

    failHistory = false
    await user.click(within(timelineAlert).getByRole('button', { name: /আবার চেষ্টা করুন/ }))

    expect(await screen.findByText('বিক্রির তথ্য জমা দেওয়া হয়েছে')).toBeInTheDocument()
    expect(screen.queryByText(/\+8801700000001|\+8801700000002|usr-farmer-01|usr-buyer-01/)).not.toBeInTheDocument()
  })
})
