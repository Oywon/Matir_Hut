import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../App'
import { clearAuthTokens, storeAuthTokens } from '../../api/client'
import { API_BASE_URL, ENDPOINTS } from '../../api/endpoints'
import type { Lot, StockMovementCreate } from '../../api/types'
import { AuthProvider } from '../../auth/AuthContext'
import { ProtectedRoute } from '../../auth/ProtectedRoute'
import i18n from '../../i18n'
import { MOCK_LOTS } from '../../mocks/fixtures'
import { server } from '../../mocks/server'
import { Release } from './Release'

const apiUrl = (path: string) => `${API_BASE_URL}${path}`

function renderRelease(lotId = 'lot-001') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[`/buyer/lots/${lotId}/release`]}>
          <Routes>
            <Route path="/login" element={<div>Login page</div>} />
            <Route path="/buyer/lots" element={<div>Buyer lots page</div>} />
            <Route
              path="/buyer/lots/:id/declare-stock"
              element={<div>Stock declaration page</div>}
            />
            <Route
              path="/buyer/lots/:id/release"
              element={
                <ProtectedRoute allowedRoles={['buyer']}>
                  <Release />
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

function renderRealReleaseApp(lotId = 'lot-001') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[`/buyer/lots/${lotId}/release`]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('Buyer Release flow (Phase 7.2)', () => {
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
    const unauthView = renderRealReleaseApp('lot-001')
    expect(await screen.findByRole('heading', { name: 'আবার স্বাগতম' })).toBeInTheDocument()
    unauthView.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    const wrongRoleView = renderRealReleaseApp('lot-001')
    expect(await screen.findByRole('heading', { name: 'প্রবেশাধিকার নেই' })).toBeInTheDocument()
    expect(screen.queryByLabelText('ছাড়কৃত পরিমাণ (কেজি)')).not.toBeInTheDocument()
    wrongRoleView.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token-buyer' })
    renderRealReleaseApp('lot-001')
    expect(await screen.findByRole('heading', { name: 'মজুত ছাড় ফর্ম' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'মজুত ছাড় নথিভুক্ত করুন' })).toBeInTheDocument()
  })

  it('handles invalid lot ID, 404 not found, foreign buyer ownership, and network retry', async () => {
    let fetchCount = 0
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () => {
        fetchCount += 1
        return HttpResponse.json(MOCK_LOTS)
      }),
    )

    const invalidView = renderRelease('invalid!id')
    expect(await screen.findByRole('heading', { name: 'লট আইডি সঠিক নয়' })).toBeInTheDocument()
    expect(fetchCount).toBe(0)
    invalidView.unmount()

    const missingView = renderRelease('lot-unknown')
    expect(await screen.findByRole('heading', { name: 'লটটি পাওয়া যায়নি' })).toBeInTheDocument()
    missingView.unmount()

    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () =>
        HttpResponse.json([{ ...MOCK_LOTS[0], buyer_id: 'usr-buyer-99' }]),
      ),
    )
    const foreignView = renderRelease('lot-001')
    expect(await screen.findByRole('heading', { name: 'প্রবেশাধিকার নেই' })).toBeInTheDocument()
    expect(screen.queryByLabelText('ছাড়কৃত পরিমাণ (কেজি)')).not.toBeInTheDocument()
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
    renderRelease('lot-001')
    expect(await screen.findByRole('heading', { name: 'তথ্য লোড করা যায়নি' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /আবার চেষ্টা করুন/ }))
    expect(await screen.findByRole('heading', { name: 'মজুত ছাড় ফর্ম' })).toBeInTheDocument()
  })

  it('blocks release on undeclared or empty-stock lots and surfaces server-stamped date disclosure', async () => {
    const undeclaredView = renderRelease('lot-002')
    expect(
      await screen.findByRole('heading', { name: 'ছাড়ের আগে মজুতের ঘোষণা প্রয়োজন' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /মজুতের ঘোষণা দিন/ })).toHaveAttribute(
      'href',
      '/buyer/lots/lot-002/declare-stock',
    )
    expect(screen.queryByLabelText('ছাড়কৃত পরিমাণ (কেজি)')).not.toBeInTheDocument()
    undeclaredView.unmount()

    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () =>
        HttpResponse.json([{ ...MOCK_LOTS[0], remaining_quantity_kg: '0.000' }]),
      ),
    )
    const emptyView = renderRelease('lot-001')
    expect(await screen.findByRole('heading', { name: 'কোনো অবশিষ্ট মজুত নেই' })).toBeInTheDocument()
    expect(screen.queryByLabelText('ছাড়কৃত পরিমাণ (কেজি)')).not.toBeInTheDocument()
    emptyView.unmount()
  })

  it('validates positive decimal format, excessive quantity against available stock, and notes length before POST', async () => {
    let postCalled = false
    server.use(
      http.post(apiUrl('/inventory/lots/:lotId/movements'), () => {
        postCalled = true
        return HttpResponse.json({ remaining_quantity_kg: '380.000' })
      }),
    )

    const user = userEvent.setup()
    renderRelease('lot-001')

    const qtyInput = await screen.findByLabelText('ছাড়কৃত পরিমাণ (কেজি)')
    const lotIdInput = screen.getByLabelText('লট আইডি (শুধুমাত্র পাঠযোগ্য)')
    const actualDateInput = screen.getByLabelText('প্রকৃত ছাড়ের তারিখ')
    const notesInput = screen.getByLabelText('নোট (ঐচ্ছিক)')
    const submitBtn = screen.getByRole('button', { name: 'মজুত ছাড় নথিভুক্ত করুন' })

    expect(lotIdInput).toHaveAttribute('readonly')
    expect(lotIdInput).toHaveValue('lot-001')
    expect(actualDateInput).toHaveAttribute('readonly')
    expect(
      screen.getByText(/ব্যাকএন্ড API বর্তমানে কাস্টম ছাড়ের তারিখ পাঠানোর ইনপুট সমর্থন করে না/),
    ).toBeInTheDocument()

    // Empty quantity
    await user.click(submitBtn)
    expect(await screen.findByText('অনুগ্রহ করে ছাড়কৃত পরিমাণ লিখুন।')).toBeInTheDocument()
    expect(postCalled).toBe(false)

    // Zero, negative, invalid decimals
    for (const invalidValue of ['0', '-5', '১২.৩৪৫৬', 'abc']) {
      await user.clear(qtyInput)
      await user.type(qtyInput, invalidValue)
      await user.click(submitBtn)
      expect(
        await screen.findByText(
          'শূন্যের চেয়ে বড় সঠিক সংখ্যা দিন (সর্বোচ্চ ৩ দশমিক ঘর এবং ৯ পূর্ণসংখ্যা)।',
        ),
      ).toBeInTheDocument()
      expect(postCalled).toBe(false)
    }

    // Excessive quantity (> 380.000)
    await user.clear(qtyInput)
    await user.type(qtyInput, '380.001')
    await user.click(submitBtn)
    expect(
      await screen.findByText(/ছাড়কৃত পরিমাণ উপলব্ধ ৩৮০\.০০০ কেজির বেশি হতে পারবে না।/),
    ).toBeInTheDocument()
    expect(postCalled).toBe(false)

    // Excessively long note (> 1000 chars)
    await user.clear(qtyInput)
    await user.type(qtyInput, '10')
    await user.click(notesInput)
    await user.paste('ক'.repeat(1001))
    await user.click(submitBtn)
    expect(
      await screen.findByText(/নোট সর্বোচ্চ ১,০০০|নোট সর্বোচ্চ ১০০০ অক্ষরের মধ্যে হতে হবে।/),
    ).toBeInTheDocument()
    expect(postCalled).toBe(false)
  })

  it('prevents duplicate submit, preserves inputs on 422/409/500/network failures, and refreshes lot stock on success', async () => {
    let postCount = 0
    let capturedPayload: Record<string, unknown> | null = null
    let mode: '422' | '409-inventory' | '500' | 'network' | 'success' = '422'
    let serverLot: Lot = { ...MOCK_LOTS[0] }

    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () => HttpResponse.json([serverLot])),
      http.post(apiUrl('/inventory/lots/:lotId/movements'), async ({ request }) => {
        postCount += 1
        capturedPayload = (await request.json()) as Record<string, unknown>

        if (mode === '422') {
          return HttpResponse.json(
            { detail: 'Movement quantity exceeds remaining inventory' },
            { status: 422 },
          )
        }
        if (mode === '409-inventory') {
          serverLot = { ...serverLot, remaining_quantity_kg: '200.000' }
          return HttpResponse.json(
            { detail: 'Inventory changed or is insufficient; reload and try again' },
            { status: 409 },
          )
        }
        if (mode === '500') {
          return HttpResponse.json({ detail: 'Server failure' }, { status: 500 })
        }
        if (mode === 'network') {
          return HttpResponse.error()
        }

        await delay(80)
        const payload = capturedPayload as unknown as StockMovementCreate
        serverLot = { ...serverLot, remaining_quantity_kg: '354.500' }
        return HttpResponse.json({
          movement: {
            id: 'mov-099',
            lot_id: serverLot.id,
            actor_id: 'usr-buyer-01',
            movement_type: payload.movement_type,
            quantity_kg: payload.quantity_kg,
            note: payload.note ?? null,
          },
          remaining_quantity_kg: '354.500',
        })
      }),
    )

    const user = userEvent.setup()
    renderRelease('lot-001')

    const qtyInput = await screen.findByLabelText('ছাড়কৃত পরিমাণ (কেজি)')
    const notesInput = screen.getByLabelText('নোট (ঐচ্ছিক)')
    const submitBtn = screen.getByRole('button', { name: 'মজুত ছাড় নথিভুক্ত করুন' })

    // Enter Bangla decimal + note
    await user.type(qtyInput, '২৫.৫')
    await user.type(notesInput, '  পাইকারি ডেলিভারি  ')

    // 422 preserves input
    await user.click(submitBtn)
    expect(
      await screen.findByText(/ছাড়কৃত পরিমাণ বা তথ্য ব্যাকএন্ড নিয়ম অনুযায়ী সঠিক নয়/),
    ).toBeInTheDocument()
    expect(qtyInput).toHaveValue('২৫.৫')
    expect(notesInput).toHaveValue('  পাইকারি ডেলিভারি  ')

    // 500 preserves input
    mode = '500'
    await user.click(submitBtn)
    expect(
      await screen.findByText('মজুত ছাড় নথিভুক্ত করা যায়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।'),
    ).toBeInTheDocument()
    expect(qtyInput).toHaveValue('২৫.৫')

    // Network preserves input
    mode = 'network'
    await user.click(submitBtn)
    expect(
      await screen.findByText(
        'সার্ভারের সঙ্গে সংযোগ পাওয়া যায়নি। আপনার লেখা সংরক্ষিত আছে—আবার চেষ্টা করুন।',
      ),
    ).toBeInTheDocument()

    // Success + double-click lock + no invented release_date field
    mode = 'success'
    postCount = 0
    await user.dblClick(submitBtn)

    await waitFor(() => {
      expect(postCount).toBe(1)
    })
    expect(capturedPayload).toEqual({
      movement_type: 'release',
      quantity_kg: '25.5',
      note: 'পাইকারি ডেলিভারি',
    })
    expect(capturedPayload).not.toHaveProperty('release_date')
    expect(capturedPayload).not.toHaveProperty('actual_release_date')

    expect(
      await screen.findByText(/২৫\.৫ কেজি মজুত ছাড় নথিভুক্ত হয়েছে। বর্তমান অবশিষ্ট মজুত: ৩৫৪\.৫০০ কেজি।/),
    ).toBeInTheDocument()
    expect(screen.getByText('৩৫৪.৫০০ কেজি')).toBeInTheDocument()
    expect(qtyInput).toHaveValue('')
    expect(notesInput).toHaveValue('')

    // 409 inventory changed refreshes available stock display
    mode = '409-inventory'
    await user.type(qtyInput, '10')
    await user.click(submitBtn)
    expect(
      await screen.findByText(/মজুতের পরিমাণ পরিবর্তিত হয়েছে বা পর্যাপ্ত নয়/),
    ).toBeInTheDocument()
    expect(await screen.findByText('২০০.০০০ কেজি')).toBeInTheDocument()
  })

  it('renders cleanly in English when language is switched to en', async () => {
    await i18n.changeLanguage('en')
    renderRelease('lot-001')

    expect(await screen.findByRole('heading', { name: 'Stock release form' })).toBeInTheDocument()
    expect(screen.getByText('Current available stock')).toBeInTheDocument()
    expect(screen.getByText('380.000 kg')).toBeInTheDocument()
    expect(screen.getByLabelText('Lot ID (read-only)')).toHaveValue('lot-001')
    expect(screen.getByLabelText('Released quantity (kg)')).toBeInTheDocument()
    expect(screen.getByLabelText('Actual release date')).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Notes (optional)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Record stock release' })).toBeInTheDocument()
  })

  it('handles loading state, disabled submit button while loading, 403/500 API failures, missing route param, unexpected payload, and unavailable quantity', async () => {
    // Missing route param renders invalid ID without network fetch
    const missingParamQueryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const missingParamView = render(
      <QueryClientProvider client={missingParamQueryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/buyer/lots/release']}>
            <Routes>
              <Route
                path="/buyer/lots/release"
                element={
                  <ProtectedRoute allowedRoles={['buyer']}>
                    <Release />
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

    // Initial loading skeleton -> unexpected non-array JSON
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), async () => {
        await delay(80)
        return HttpResponse.json({ bad: true })
      }),
    )
    const unexpectedView = renderRelease('lot-001')
    expect(await screen.findByText('লট ও মজুতের তথ্য লোড হচ্ছে…')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true')
    expect(await screen.findByRole('heading', { name: 'তথ্য লোড করা যায়নি' })).toBeInTheDocument()
    unexpectedView.unmount()

    // 403 and 500 responses on GET /inventory/lots
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () =>
        HttpResponse.json({ detail: 'Forbidden' }, { status: 403 }),
      ),
    )
    const getForbiddenView = renderRelease('lot-001')
    expect(await screen.findByRole('heading', { name: 'প্রবেশাধিকার নেই' })).toBeInTheDocument()
    getForbiddenView.unmount()

    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () =>
        HttpResponse.json({ detail: 'Internal error' }, { status: 500 }),
      ),
    )
    const getServerErrorView = renderRelease('lot-001')
    expect(await screen.findByRole('heading', { name: 'তথ্য লোড করা যায়নি' })).toBeInTheDocument()
    getServerErrorView.unmount()

    // Unavailable / malformed remaining quantity safely blocks release without crashing
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () =>
        HttpResponse.json([{ ...MOCK_LOTS[0], remaining_quantity_kg: 'not-a-number' }]),
      ),
    )
    const unavailableQtyView = renderRelease('lot-001')
    expect(await screen.findByRole('heading', { name: 'কোনো অবশিষ্ট মজুত নেই' })).toBeInTheDocument()
    expect(screen.getAllByText('তথ্য পাওয়া যায়নি').length).toBeGreaterThanOrEqual(1)
    unavailableQtyView.unmount()

    // Submit button disabled + loading text while in-flight, followed by 403 on POST
    server.use(
      http.get(apiUrl(ENDPOINTS.inventory.lots), () => HttpResponse.json(MOCK_LOTS)),
      http.post(apiUrl('/inventory/lots/:lotId/movements'), async () => {
        await delay(90)
        return HttpResponse.json({ detail: 'This lot belongs to another buyer' }, { status: 403 })
      }),
    )

    const user = userEvent.setup()
    renderRelease('lot-001')

    const qtyInput = await screen.findByLabelText('ছাড়কৃত পরিমাণ (কেজি)')
    const submitBtn = screen.getByRole('button', { name: 'মজুত ছাড় নথিভুক্ত করুন' })

    await user.type(qtyInput, '15')
    await user.click(submitBtn)

    await waitFor(() => {
      expect(submitBtn).toBeDisabled()
      expect(submitBtn).toHaveTextContent('নথিভুক্ত হচ্ছে…')
    })

    expect(
      await screen.findByText('এই লট থেকে মজুত ছাড় নথিভুক্ত করার অনুমতি আপনার অ্যাকাউন্টের নেই।'),
    ).toBeInTheDocument()
  })
})
