import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import { API_BASE_URL, ENDPOINTS } from '../../api/endpoints'
import { storeAuthTokens } from '../../api/client'
import i18n from '../../i18n'
import { server } from '../../mocks/server'
import { ONBOARDING_PREFS_STORAGE_KEY } from './onboardingConfig'

function renderOnboarding() {
  window.history.pushState({}, '', '/onboarding')
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  )
}

describe('Onboarding page', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('bn')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('requires mandatory consent before submitting onboarding', async () => {
    const user = userEvent.setup()
    renderOnboarding()

    await user.type(screen.getByLabelText('পূর্ণ নাম'), 'আব্দুল করিম')
    await user.selectOptions(screen.getByLabelText('উপজেলা'), 'Faridpur Sadar')
    await user.click(screen.getByRole('button', { name: /অনবোর্ডিং সম্পন্ন করুন/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'এগিয়ে যেতে সম্মতি প্রদান করা বাধ্যতামূলক',
    )
    expect(localStorage.getItem(ONBOARDING_PREFS_STORAGE_KEY)).toBeNull()

    await user.click(screen.getByRole('checkbox'))
    await user.selectOptions(screen.getByLabelText('পছন্দের ভাষা'), 'en')
    await user.click(screen.getByRole('button', { name: /অনবোর্ডিং সম্পন্ন করুন/ }))

    await waitFor(() => {
      expect(i18n.language).toBe('en')
      expect(localStorage.getItem(ONBOARDING_PREFS_STORAGE_KEY)).toContain('Faridpur Sadar')
    })
  })

  it('handles API failure safely when verifying an authenticated session', async () => {
    const user = userEvent.setup()
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })
    renderOnboarding()

    expect(await screen.findByDisplayValue(/রহিম উদ্দিন/)).toBeInTheDocument()

    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.users.me}`, () =>
        HttpResponse.json({ detail: 'Internal server error' }, { status: 500 }),
      ),
    )

    await user.selectOptions(screen.getByLabelText('উপজেলা'), 'Pabna Sadar')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /অনবোর্ডিং সম্পন্ন করুন/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('প্রোফাইল যাচাইয়ের সময় সমস্যা হয়েছে')
  })

  it('validates short fullName, missing upazila, and degrades gracefully when localStorage fails', async () => {
    const user = userEvent.setup()
    renderOnboarding()

    await user.type(screen.getByLabelText('পূর্ণ নাম'), 'ক')
    await user.click(screen.getByRole('button', { name: /অনবোর্ডিং সম্পন্ন করুন/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('কমপক্ষে ২ অক্ষর')

    await user.type(screen.getByLabelText('পূর্ণ নাম'), 'রিম')
    await user.click(screen.getByRole('button', { name: /অনবোর্ডিং সম্পন্ন করুন/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('উপজেলা নির্বাচন করুন')

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })
    await user.selectOptions(screen.getByLabelText('উপজেলা'), 'Faridpur Sadar')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /অনবোর্ডিং সম্পন্ন করুন/ }))

    expect(await screen.findByRole('status')).toHaveTextContent('স্থানীয়ভাবে সংরক্ষিত হয়েছে')
  })
})
