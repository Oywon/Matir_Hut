import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import { API_BASE_URL, ENDPOINTS } from '../../api/endpoints'
import i18n from '../../i18n'
import { server } from '../../mocks/server'

function renderAt(path = '/login') {
  window.history.pushState({}, '', path)
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  )
}

describe('Login OTP authentication', () => {
  beforeEach(async () => {
    vi.stubEnv('VITE_ENABLE_MOCK_AUTH', 'false')
    await i18n.changeLanguage('bn')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('renders Bangladesh phone input and rejects invalid phone numbers in Bangla', async () => {
    const user = userEvent.setup()
    renderAt('/login')

    const phoneInput = screen.getByLabelText('মোবাইল নম্বর')
    expect(phoneInput).toBeInTheDocument()

    await user.type(phoneInput, '12345')
    await user.click(screen.getByRole('button', { name: 'ওটিপি পাঠান' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'সঠিক বাংলাদেশি মোবাইল নম্বর দিন',
    )
  })

  it('accepts Bangla digits, requests OTP, and verifies farmer to /farmer/price', async () => {
    const user = userEvent.setup()
    renderAt('/login')

    const phoneInput = screen.getByLabelText('মোবাইল নম্বর')
    await user.type(phoneInput, '০১৭০০০০০০০১')

    await user.click(screen.getByRole('button', { name: 'ওটিপি পাঠান' }))
    expect(await screen.findByRole('status')).toHaveTextContent('৬ সংখ্যার ওটিপি পাঠানো হয়েছে')
    expect(screen.getByRole('button', { name: /পুনরায় পাঠানো যাবে/ })).toBeDisabled()

    const otpInput = screen.getByLabelText('৬ সংখ্যার ওটিপি কোড')
    await user.type(otpInput, '১২৩৪৫৬')
    await user.click(screen.getByRole('button', { name: /ওটিপি যাচাই করুন/ }))

    await waitFor(() => {
      expect(window.location.pathname).toBe('/farmer/price')
    })
  })

  it('accepts English digits and redirects buyer to /buyer/pending', async () => {
    const user = userEvent.setup()
    renderAt('/login')

    await user.type(screen.getByLabelText('মোবাইল নম্বর'), '01700000002')
    await user.click(screen.getByRole('button', { name: 'ওটিপি পাঠান' }))
    await screen.findByRole('status')

    await user.type(screen.getByLabelText('৬ সংখ্যার ওটিপি কোড'), '123456')
    await user.click(screen.getByRole('button', { name: /ওটিপি যাচাই করুন/ }))

    await waitFor(() => {
      expect(window.location.pathname).toBe('/buyer/pending')
    })
  })

  it('shows a Bangla error on invalid OTP', async () => {
    const user = userEvent.setup()
    renderAt('/login')

    await user.type(screen.getByLabelText('মোবাইল নম্বর'), '01700000001')
    await user.type(screen.getByLabelText('৬ সংখ্যার ওটিপি কোড'), '999999')
    await user.click(screen.getByRole('button', { name: /ওটিপি যাচাই করুন/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ওটিপি কোডটি সঠিক নয় অথবা মেয়াদ শেষ হয়েছে',
    )
  })

  it('blocks unauthorized farmer users from accessing /admin', async () => {
    const user = userEvent.setup()
    renderAt('/login')

    await user.type(screen.getByLabelText('মোবাইল নম্বর'), '01700000001')
    await user.type(screen.getByLabelText('৬ সংখ্যার ওটিপি কোড'), '123456')
    await user.click(screen.getByRole('button', { name: /ওটিপি যাচাই করুন/ }))

    await waitFor(() => {
      expect(window.location.pathname).toBe('/farmer/price')
    })

    renderAt('/admin')
    expect(await screen.findByRole('alert')).toHaveTextContent('প্রবেশাধিকার নেই')
  })

  it('handles OTP request API failures (429 / 500) cleanly in Bangla', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${API_BASE_URL}${ENDPOINTS.auth.requestPhoneVerification}`, () =>
        HttpResponse.json(
          { detail: 'Verification requests are temporarily limited' },
          { status: 429, headers: { 'Retry-After': '3600' } },
        ),
      ),
    )

    renderAt('/login')
    await user.type(screen.getByLabelText('মোবাইল নম্বর'), '01700000001')
    await user.click(screen.getByRole('button', { name: 'ওটিপি পাঠান' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('অনেকবার চেষ্টা করা হয়েছে')
  })

  it('opens the farmer demo without an API call or tokens, survives reload and signs out', async () => {
    const user = userEvent.setup()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const first = renderAt()
    await user.click(screen.getByRole('tab', { name: 'পাসওয়ার্ড দিয়ে প্রবেশ' }))
    await user.click(screen.getByRole('button', { name: 'ডেমো তথ্য বসান' }))
    expect(screen.getByLabelText('মোবাইল নম্বর')).toHaveValue('01700000001')
    expect(screen.getByLabelText('পাসওয়ার্ড')).toHaveValue('12345')
    await user.click(screen.getByRole('button', { name: /লগইন করুন/ }))
    expect(await screen.findByText('স্বাগতম, ডেমো কৃষক!')).toBeVisible()
    expect(window.location.search).toBe('?demo=1')
    expect(sessionStorage.getItem('access_token')).toBeNull()
    expect(sessionStorage.getItem('refresh_token')).toBeNull()
    first.unmount()
    renderAt('/market?demo=1')
    expect(screen.getByText('স্বাগতম, ডেমো কৃষক!')).toBeVisible()
    await user.click(screen.getByRole('button', { name: /ডেমো কৃষক/ }))
    await user.click(screen.getByRole('menuitem', { name: 'লগআউট' }))
    expect(window.location.pathname).toBe('/login')
    expect(screen.queryByRole('button', { name: /ডেমো কৃষক/ })).toBeNull()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('accepts Bengali digits for the demo phone but never authorizes private pages', async () => {
    const user = userEvent.setup()
    const first = renderAt('/login?method=password')
    await user.type(screen.getByLabelText('মোবাইল নম্বর'), '০১৭০০০০০০০১')
    await user.type(screen.getByLabelText('পাসওয়ার্ড'), '12345')
    await user.click(screen.getByRole('button', { name: /লগইন করুন/ }))
    expect(await screen.findByText('স্বাগতম, ডেমো কৃষক!')).toBeVisible()
    first.unmount()
    renderAt('/farmer/lots')
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
  })

  it('supports password login tab, redirects by role, and sanitizes raw backend errors', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${API_BASE_URL}${ENDPOINTS.auth.login}`, async ({ request }) => {
        const body = (await request.json().catch(() => null)) as { password?: string } | null
        if (body?.password === 'wrong') {
          return HttpResponse.json(
            { detail: 'Traceback sqlalchemy.exc.OperationalError secret' },
            { status: 401 },
          )
        }
        return HttpResponse.json({
          access_token: 'mock-dev-access-token-farmer',
          refresh_token: 'mock-dev-refresh-token-farmer',
          token_type: 'bearer',
          expires_in: 900,
          user: {
            id: 'usr-farmer-01',
            name: 'মোঃ রহিম উদ্দিন',
            phone: '+8801700000001',
            role: 'farmer',
            phone_verified: true,
          },
        })
      }),
    )

    renderAt('/login')
    await user.click(screen.getByRole('tab', { name: 'পাসওয়ার্ড দিয়ে প্রবেশ' }))
    await user.type(screen.getByLabelText('মোবাইল নম্বর'), '01700000001')
    await user.type(screen.getByLabelText('পাসওয়ার্ড'), 'wrong')
    await user.click(screen.getByRole('button', { name: /লগইন করুন/ }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('লগইন করুন')
    expect(alert).not.toHaveTextContent(/Traceback|sqlalchemy|secret/i)

    await user.clear(screen.getByLabelText('পাসওয়ার্ড'))
    await user.type(screen.getByLabelText('পাসওয়ার্ড'), 'valid-demo-pass')
    await user.click(screen.getByRole('button', { name: /লগইন করুন/ }))

    await waitFor(() => {
      expect(window.location.pathname).toBe('/farmer/price')
    })
  })
})
