import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { storeAuthTokens } from '../api/client'
import { AuthProvider } from '../auth/AuthContext'
import i18n from '../i18n'
import { AppShell } from '../layout/AppShell'
import { AppealModal } from '../pages/buyer/AppealModal'
import { RejectLotModal } from '../pages/buyer/RejectLotModal'
import { DisputeModal } from '../pages/farmer/DisputeModal'
import { LotStatusBadge } from '../pages/farmer/LotStatusBadge'
import { LoginPage } from '../pages/auth/Login'
import { OnboardingPage } from '../pages/auth/Onboarding'
import { ToastProvider } from './ToastProvider'

function renderWithProviders(ui: React.ReactNode, initialPath = '/') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={[initialPath]}>{ui}</MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe('Accessibility improvements (Phase 9.2)', () => {
  beforeEach(async () => {
    vi.stubEnv('VITE_ENABLE_MOCK_AUTH', 'false')
    await i18n.changeLanguage('bn')
  })

  it('renders skip-to-content link, semantic landmarks, and supports Escape on user menu in AppShell', async () => {
    const user = userEvent.setup()
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })

    renderWithProviders(
      <AppShell>
        <main>
          <h1>টেস্ট পাতা</h1>
        </main>
      </AppShell>,
    )

    const skipLink = screen.getByRole('link', { name: 'মূল বিষয়বস্তুতে যান' })
    expect(skipLink).toHaveAttribute('href', '#main-content')
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()

    const userTrigger = await screen.findByRole('button', { name: /রহিম উদ্দিন/ })
    await user.click(userTrigger)
    expect(screen.getByRole('menu')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(userTrigger).toHaveFocus()
  })

  it('exposes accessible tablist/tabpanel and invalid field associations on Login and Onboarding', async () => {
    const user = userEvent.setup()
    const loginView = renderWithProviders(<LoginPage />, '/login')

    const otpTab = screen.getByRole('tab', { name: 'ওটিপি দিয়ে প্রবেশ' })
    const passwordTab = screen.getByRole('tab', { name: 'পাসওয়ার্ড দিয়ে প্রবেশ' })
    expect(otpTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel')).toBeInTheDocument()

    await user.click(passwordTab)
    expect(passwordTab).toHaveAttribute('aria-selected', 'true')
    const passwordPanel = screen.getByRole('tabpanel')
    expect(within(passwordPanel).getByLabelText('পাসওয়ার্ড')).toHaveAttribute('aria-required', 'true')

    await user.click(within(passwordPanel).getByRole('button', { name: /লগইন করুন/ }))
    const phoneInput = within(passwordPanel).getByLabelText('মোবাইল নম্বর')
    expect(phoneInput).toHaveAttribute('aria-invalid', 'true')
    loginView.unmount()

    renderWithProviders(<OnboardingPage />, '/onboarding')
    await user.click(screen.getByRole('button', { name: /অনবোর্ডিং সম্পন্ন করুন/ }))
    const nameInput = screen.getByLabelText('পূর্ণ নাম')
    expect(nameInput).toHaveAttribute('aria-invalid', 'true')
    expect(nameInput).toHaveAttribute('aria-required', 'true')
  })

  it('traps focus inside DisputeModal, RejectLotModal, and AppealModal and restores focus on close', async () => {
    const user = userEvent.setup()
    const disputeTriggerRef = createRef<HTMLButtonElement>()
    const onClose = vi.fn()

    const { rerender } = render(
      <div>
        <button ref={disputeTriggerRef} type="button">
          Open Dispute
        </button>
        <DisputeModal
          isOpen
          reason=""
          onReasonChange={() => {}}
          validationError=""
          submitError=""
          isSubmitting={false}
          onClose={onClose}
          onSubmit={() => {}}
          triggerRef={disputeTriggerRef}
        />
      </div>,
    )

    const dialog = screen.getByRole('dialog')
    const textarea = within(dialog).getByLabelText(/বিরোধের কারণ/)
    expect(textarea).toHaveFocus()

    // Shift+Tab from first focusable element inside dialog or Tab cycle stays inside dialog
    await user.tab()
    expect(dialog.contains(document.activeElement)).toBe(true)
    await user.tab()
    expect(dialog.contains(document.activeElement)).toBe(true)
    await user.tab()
    expect(dialog.contains(document.activeElement)).toBe(true)

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)

    rerender(
      <div>
        <button ref={disputeTriggerRef} type="button">
          Open Dispute
        </button>
        <DisputeModal
          isOpen={false}
          reason=""
          onReasonChange={() => {}}
          validationError=""
          submitError=""
          isSubmitting={false}
          onClose={onClose}
          onSubmit={() => {}}
          triggerRef={disputeTriggerRef}
        />
      </div>,
    )
    expect(disputeTriggerRef.current).toHaveFocus()

    // RejectLotModal & AppealModal accessible dialogs
    const rejectRef = createRef<HTMLButtonElement>()
    const appealRef = createRef<HTMLButtonElement>()
    const rejectView = render(
      <RejectLotModal
        isOpen
        lotId="txn-1"
        reason=""
        onReasonChange={() => {}}
        validationError=""
        submitError=""
        isSubmitting={false}
        onClose={() => {}}
        onSubmit={() => {}}
        triggerRef={rejectRef}
      />,
    )
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true')
    rejectView.unmount()

    render(
      <AppealModal
        isOpen
        alerts={[]}
        isLoadingAlerts={false}
        isAlertsError={false}
        onRetryAlerts={() => {}}
        selectedAlertId=""
        onSelectAlert={() => {}}
        reason=""
        onReasonChange={() => {}}
        validationError=""
        submitError=""
        isSubmitting={false}
        onClose={() => {}}
        onSubmit={() => {}}
        triggerRef={appealRef}
      />,
    )
    const appealDialog = screen.getByRole('dialog')
    expect(appealDialog).toHaveFocus()
    await user.tab({ shift: true })
    expect(appealDialog.contains(document.activeElement)).toBe(true)
  })

  it('renders status badges with both decorative icon and readable Bangla text', () => {
    const { container } = render(
      <div>
        <LotStatusBadge status="pending" />
        <LotStatusBadge status="confirmed" />
        <LotStatusBadge status="disputed" />
      </div>,
    )

    expect(screen.getByText('অপেক্ষমাণ')).toBeInTheDocument()
    expect(screen.getByText('নিশ্চিত')).toBeInTheDocument()
    expect(screen.getByText('বিরোধপূর্ণ')).toBeInTheDocument()
    expect(container.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(3)
  })
})
