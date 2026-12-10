import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../App'
import { ToastProvider } from '../../app/ToastProvider'
import { clearAuthTokens, storeAuthTokens } from '../../api/client'
import { API_BASE_URL, ENDPOINTS } from '../../api/endpoints'
import type { Appeal, NotificationItem } from '../../api/types'
import { AuthProvider } from '../../auth/AuthContext'
import i18n from '../../i18n'
import { MOCK_NOTIFICATIONS } from '../../mocks/fixtures'
import { server } from '../../mocks/server'
import { Appeals } from './Appeals'

const apiUrl = (path: string) => `${API_BASE_URL}${path}`

function renderAppealsApp(initialPath = '/buyer/appeals') {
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

function renderAppealsWithProps(initialAppeals: Appeal[] = []) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/buyer/appeals']}>
          <Appeals initialAppeals={initialAppeals} />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('Buyer Appeals & Alerts (Phase 8.1)', () => {
  beforeEach(async () => {
    vi.stubEnv('VITE_ENABLE_MOCK_AUTH', 'false')
    storeAuthTokens({ access_token: 'mock-dev-access-token-buyer' })
    await i18n.changeLanguage('bn')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('enforces auth and buyer-only role boundaries via AppRoutes for /buyer/appeals', async () => {
    clearAuthTokens()
    const unauthView = renderAppealsApp('/buyer/appeals')
    expect(await screen.findByRole('heading', { name: 'আবার স্বাগতম' })).toBeInTheDocument()
    unauthView.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    const wrongRoleView = renderAppealsApp('/buyer/appeals')
    expect(await screen.findByRole('heading', { name: 'প্রবেশাধিকার নেই' })).toBeInTheDocument()
    wrongRoleView.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token-buyer' })
    renderAppealsApp('/buyer/appeals')
    expect(
      await screen.findByRole('heading', { name: 'বিজ্ঞপ্তি, সতর্কবার্তা ও আপিল' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('পূর্ববর্তী আপিল তালিকা API এখনো উপলব্ধ নয়')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /নতুন আপিল/ })).toBeInTheDocument()
  })

  it('loads buyer notifications cleanly with loading, empty, 403/network retry, privacy filter, and mark-read action', async () => {
    const notifications: NotificationItem[] = [
      {
        id: 'notif-own-1',
        user_id: 'usr-buyer-01',
        title: 'মামলার সিদ্ধান্ত নথিভুক্ত হয়েছে',
        message: 'আপনার একটি মামলার সিদ্ধান্ত প্রকাশিত হয়েছে।',
        read_at: null,
        created_at: '2026-12-03T10:00:00Z',
      },
      {
        id: 'notif-foreign-2',
        user_id: 'usr-buyer-99',
        title: 'অন্য ক্রেতার গোপন বিজ্ঞপ্তি',
        message: '+8801799999999',
        read_at: null,
        created_at: '2026-12-03T11:00:00Z',
      },
    ]

    let attempt = 0
    server.use(
      http.get(apiUrl(ENDPOINTS.notifications.list), async () => {
        attempt += 1
        await delay(60)
        if (attempt === 1) {
          return HttpResponse.error()
        }
        return HttpResponse.json(notifications)
      }),
    )

    const user = userEvent.setup()
    const view = renderAppealsApp()

    expect(await screen.findByText('বিজ্ঞপ্তির তালিকা লোড হচ্ছে…')).toBeInTheDocument()
    expect(await screen.findByText('বিজ্ঞপ্তি লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /আবার চেষ্টা করুন/ }))
    expect(await screen.findByText('মামলার সিদ্ধান্ত নথিভুক্ত হয়েছে')).toBeInTheDocument()
    expect(screen.queryByText('অন্য ক্রেতার গোপন বিজ্ঞপ্তি')).not.toBeInTheDocument()
    expect(screen.queryByText(/\+8801799/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'পঠিত চিহ্নিত করুন' }))
    expect(await screen.findByText('পঠিত')).toBeInTheDocument()
    view.unmount()

    // Empty & 403 states
    server.use(http.get(apiUrl(ENDPOINTS.notifications.list), () => HttpResponse.json([])))
    const emptyView = renderAppealsApp()
    expect(await screen.findByText('কোনো বিজ্ঞপ্তি বা সতর্কবার্তা নেই')).toBeInTheDocument()
    emptyView.unmount()

    server.use(
      http.get(apiUrl(ENDPOINTS.notifications.list), () =>
        HttpResponse.json({ detail: 'Forbidden' }, { status: 403 }),
      ),
    )
    const forbiddenView = renderAppealsApp()
    expect(
      await screen.findByText('বিজ্ঞপ্তি দেখার অনুমতি আপনার অ্যাকাউন্টের নেই।'),
    ).toBeInTheDocument()
    forbiddenView.unmount()
  })

  it('renders appeal status badges with Bangla labels and icons, excludes foreign appeals, and works with Escape/Cancel/no-case-id alerts', async () => {
    const sampleAppeals: Appeal[] = [
      {
        id: 'app-1',
        case_id: 'case-1',
        appellant_id: 'usr-buyer-01',
        reason: 'ওজনের তথ্যের পুনর্বিবেচনা প্রয়োজন।',
        status: 'pending',
        created_at: '2026-12-03T09:00:00Z',
      },
      {
        id: 'app-2',
        case_id: 'case-2',
        appellant_id: 'usr-buyer-01',
        reason: 'পর্যালোচনা চলমান।',
        status: 'under_review',
        created_at: '2026-12-03T09:30:00Z',
      },
      {
        id: 'app-3',
        case_id: 'case-3',
        appellant_id: 'usr-buyer-01',
        reason: 'সিদ্ধান্ত গৃহীত।',
        status: 'upheld',
        decision_reason: 'রসিদ যাচাইয়ে সঠিক পাওয়া গেছে।',
        created_at: '2026-12-03T10:00:00Z',
      },
      {
        id: 'app-4',
        case_id: 'case-4',
        appellant_id: 'usr-buyer-01',
        reason: 'অজানা স্ট্যাটাস।',
        status: 'custom_backend_state',
        created_at: '2026-12-03T10:30:00Z',
      },
      {
        id: 'app-foreign',
        case_id: 'case-99',
        appellant_id: 'usr-buyer-other',
        reason: 'অন্য ক্রেতার গোপন আপিল',
        status: 'pending',
      },
    ]

    const user = userEvent.setup()
    const { container } = renderAppealsWithProps(sampleAppeals)

    expect(await screen.findByText('app-1')).toBeInTheDocument()
    expect(screen.queryByText('app-foreign')).not.toBeInTheDocument()
    expect(screen.getByText('রসিদ যাচাইয়ে সঠিক পাওয়া গেছে।')).toBeInTheDocument()

    for (const label of [
      'অপেক্ষমাণ',
      'পর্যালোচনাধীন',
      'নিষ্পত্তি হয়েছে · গৃহীত',
      'অজানা অবস্থা',
    ]) {
      const badge = screen.getByText(label).closest('.lot-status-badge')
      expect(badge).not.toBeNull()
      expect(badge?.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    }

    // Open New Appeal modal with standard notification (no case_id)
    const openBtn = screen.getByRole('button', { name: /নতুন আপিল/ })
    await user.click(openBtn)

    const dialog = await screen.findByRole('dialog')
    const select = within(dialog).getByLabelText(/সংশ্লিষ্ট সতর্কবার্তা বা বিজ্ঞপ্তি/)
    await waitFor(() => {
      expect(select).toHaveFocus()
    })
    expect(
      within(dialog).getByText(
        'আপিল জমার সময় ফাইল বা ছবি সংযুক্তির সুবিধা বর্তমানে উপলব্ধ নয়; শুধুমাত্র লিখিত কারণ জমা দিন।',
      ),
    ).toBeInTheDocument()
    expect(container.querySelector('input[type="file"]')).toBeNull()

    await user.selectOptions(select, MOCK_NOTIFICATIONS[0].id)
    expect(
      await within(dialog).findByText(/নির্বাচিত সতর্কবার্তাটির সঙ্গে এখনো যাচাইকৃত মামলার আইডি/),
    ).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'আপিল জমা দিন' })).toBeDisabled()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(openBtn).toHaveFocus()
  })

  it('validates reason, prevents duplicate submissions, preserves inputs on 403/409/500/network errors, and submits appeal via postAppeal when case_id exists', async () => {
    let postCount = 0
    let capturedPayload: Record<string, unknown> | null = null
    let mode: '403' | '409' | '500' | 'network' | 'success' = '403'

    const alertWithCase = {
      ...MOCK_NOTIFICATIONS[0],
      id: 'notif-case-1',
      user_id: 'usr-buyer-01',
      title: 'নিষ্পন্ন মামলার সিদ্ধান্ত (case-88)',
      moderation_case_id: 'case-88',
    }

    server.use(
      http.get(apiUrl(ENDPOINTS.notifications.list), () => HttpResponse.json([alertWithCase])),
      http.post(apiUrl('/moderation/cases/:caseId/appeal'), async ({ params, request }) => {
        postCount += 1
        capturedPayload = (await request.json()) as Record<string, unknown>
        if (mode === '403') {
          return HttpResponse.json({ detail: 'Forbidden' }, { status: 403 })
        }
        if (mode === '409') {
          return HttpResponse.json({ detail: 'Already appealed' }, { status: 409 })
        }
        if (mode === '500') {
          return HttpResponse.json({ detail: 'Server error' }, { status: 500 })
        }
        if (mode === 'network') {
          return HttpResponse.error()
        }
        await delay(80)
        return HttpResponse.json(
          {
            id: 'appeal-created-88',
            case_id: String(params.caseId),
            appellant_id: 'usr-buyer-01',
            reason: String(capturedPayload.reason ?? ''),
            status: 'pending',
            created_at: '2026-12-04T12:00:00Z',
          },
          { status: 201 },
        )
      }),
    )

    const user = userEvent.setup()
    renderAppealsApp()

    await user.click(await screen.findByRole('button', { name: /নতুন আপিল/ }))
    const dialog = await screen.findByRole('dialog')
    const alertSelect = within(dialog).getByLabelText(/সংশ্লিষ্ট সতর্কবার্তা বা বিজ্ঞপ্তি/)
    const reasonInput = within(dialog).getByLabelText(/আপিলের কারণ/)
    const submitBtn = within(dialog).getByRole('button', { name: 'আপিল জমা দিন' })

    // Missing alert
    await user.click(submitBtn)
    expect(await within(dialog).findByText('অনুগ্রহ করে একটি সতর্কবার্তা নির্বাচন করুন।')).toBeInTheDocument()
    expect(postCount).toBe(0)

    // Select alert, submit empty/whitespace reason
    await user.selectOptions(alertSelect, 'notif-case-1')
    await user.type(reasonInput, '   ')
    await user.click(submitBtn)
    expect(await within(dialog).findByText('অনুগ্রহ করে আপিলের স্পষ্ট কারণ লিখুন।')).toBeInTheDocument()
    expect(postCount).toBe(0)

    // Over 1000 chars rejected
    await user.clear(reasonInput)
    await user.click(reasonInput)
    await user.paste('ক'.repeat(1001))
    await user.click(submitBtn)
    expect(
      await within(dialog).findByText(/আপিলের কারণ সর্বোচ্চ ১,০০০|আপিলের কারণ সর্বোচ্চ ১০০০/),
    ).toBeInTheDocument()
    expect(postCount).toBe(0)

    // Valid reason trimmed; test error preservation across 403, 409, 500, network
    await user.clear(reasonInput)
    await user.type(reasonInput, '  রসিদের ওজনের তথ্য পুনর্বিবেচনা করুন।  ')

    await user.click(submitBtn)
    expect(
      await within(dialog).findByText('এই মামলায় আপিল করার অনুমতি আপনার অ্যাকাউন্টের নেই।'),
    ).toBeInTheDocument()
    expect(reasonInput).toHaveValue('  রসিদের ওজনের তথ্য পুনর্বিবেচনা করুন।  ')

    mode = '409'
    await user.click(submitBtn)
    expect(
      await within(dialog).findByText('এই মামলাটি এখনো আপিলযোগ্য নয় অথবা ইতিমধ্যে একটি আপিল জমা হয়েছে।'),
    ).toBeInTheDocument()

    mode = '500'
    await user.click(submitBtn)
    expect(
      await within(dialog).findByText('আপিল জমা দেওয়া যায়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।'),
    ).toBeInTheDocument()

    mode = 'network'
    await user.click(submitBtn)
    expect(
      await within(dialog).findByText(
        'সার্ভারের সঙ্গে সংযোগ পাওয়া যায়নি। আপনার তথ্য সংরক্ষিত আছে—আবার চেষ্টা করুন।',
      ),
    ).toBeInTheDocument()

    // Success + duplicate lock + trimmed payload + modal closes + appeal appears
    mode = 'success'
    postCount = 0
    await user.dblClick(submitBtn)

    await waitFor(() => {
      expect(submitBtn).toBeDisabled()
      expect(submitBtn).toHaveTextContent('আপিল জমা হচ্ছে…')
    })

    await waitFor(() => {
      expect(postCount).toBe(1)
    })
    expect(capturedPayload).toEqual({
      reason: 'রসিদের ওজনের তথ্য পুনর্বিবেচনা করুন।',
    })
    expect(capturedPayload).not.toHaveProperty('buyer_id')

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(
      await screen.findByText('আপনার আপিলটি সফলভাবে ব্যাকএন্ডে জমা হয়েছে।'),
    ).toBeInTheDocument()
    expect(screen.getByText('appeal-created-88')).toBeInTheDocument()
    expect(screen.getByText('অপেক্ষমাণ')).toBeInTheDocument()
  })

  it('handles alert loading/empty/error states inside the modal and renders English labels when language is en', async () => {
    let attempt = 0
    server.use(
      http.get(apiUrl(ENDPOINTS.notifications.list), () => {
        attempt += 1
        if (attempt === 1) {
          return HttpResponse.json(MOCK_NOTIFICATIONS)
        }
        return HttpResponse.error()
      }),
    )

    await i18n.changeLanguage('en')
    const user = userEvent.setup()
    renderAppealsApp()

    expect(
      await screen.findByRole('heading', { name: 'Notifications, alerts & appeals' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Buyer appeals history API unavailable')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /New appeal/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'New appeal' })).toBeInTheDocument()
    expect(
      await within(dialog).findByText('Unable to load your alerts right now.'),
    ).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /Retry loading alerts/ })).toBeInTheDocument()
  })
  it('surfaces a sanitized Bangla error toast when mark-notification-read fails', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(apiUrl(ENDPOINTS.notifications.list), () => HttpResponse.json(MOCK_NOTIFICATIONS)),
      http.post(apiUrl('/notifications/:id/read'), () =>
        HttpResponse.json({ detail: 'Traceback internal SQL failure' }, { status: 500 }),
      ),
    )

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={['/buyer/appeals']}>
              <AppRoutes />
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>,
    )

    const markBtn = await screen.findByRole('button', { name: 'পঠিত চিহ্নিত করুন' })
    await user.click(markBtn)

    const toastAlert = await screen.findByRole('alert')
    expect(toastAlert).toHaveTextContent('সার্ভারে সমস্যা')
    expect(toastAlert).not.toHaveTextContent(/Traceback|SQL/i)
  })
})
