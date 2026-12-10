import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { storeAuthTokens } from '../api/client'
import i18n from '../i18n'
import { MOCK_BUYERS } from '../mocks/fixtures'
import { LOW_BANDWIDTH_STORAGE_KEY } from './useLowBandwidth'

function renderFullApp(initialPath = '/', queryClient?: QueryClient) {
  window.history.pushState({}, '', initialPath)
  const client =
    queryClient ??
    new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

  return {
    queryClient: client,
    ...render(
      <QueryClientProvider client={client}>
        <App />
      </QueryClientProvider>,
    ),
  }
}

describe('Low-Bandwidth Mode (Phase 9.3)', () => {
  beforeEach(async () => {
    vi.stubEnv('VITE_ENABLE_MOCK_AUTH', 'false')
    document.documentElement.dataset.lowBandwidth = 'false'
    await i18n.changeLanguage('bn')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('toggles on and off, updates Bangla/English labels, shows active banner, and persists to localStorage', async () => {
    const user = userEvent.setup()
    const { queryClient, unmount } = renderFullApp('/')

    const toggle = screen.getByRole('button', { name: 'লো-ব্যান্ডউইথ মোড চালু বা বন্ধ করুন' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    expect(toggle).toHaveTextContent('বন্ধ')
    expect(document.documentElement.dataset.lowBandwidth).toBe('false')

    await user.click(toggle)

    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(toggle).toHaveTextContent('চালু')
    expect(localStorage.getItem(LOW_BANDWIDTH_STORAGE_KEY)).toBe('true')
    expect(document.documentElement.dataset.lowBandwidth).toBe('true')
    expect(screen.getByRole('status')).toHaveTextContent('লো-ব্যান্ডউইথ মোড সক্রিয়')
    expect(queryClient.getDefaultOptions().queries?.refetchOnWindowFocus).toBe(false)
    expect(queryClient.getDefaultOptions().queries?.refetchOnReconnect).toBe(false)

    // Switch to English and verify label updates
    await user.click(screen.getByRole('button', { name: 'EN' }))
    expect(
      screen.getByRole('button', { name: 'Toggle Low-Bandwidth Mode' }),
    ).toHaveTextContent('On')
    expect(screen.getByRole('status')).toHaveTextContent('Low-Bandwidth Mode active')

    // Simulate page refresh / remount: preference is restored
    unmount()
    renderFullApp('/')
    const restoredToggle = screen.getByRole('button', { name: 'Toggle Low-Bandwidth Mode' })
    expect(restoredToggle).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement.dataset.lowBandwidth).toBe('true')

    // Turn off via the active indicator button
    await user.click(screen.getByRole('button', { name: 'Turn off' }))
    expect(restoredToggle).toHaveAttribute('aria-pressed', 'false')
    expect(localStorage.getItem(LOW_BANDWIDTH_STORAGE_KEY)).toBe('false')
    expect(document.documentElement.dataset.lowBandwidth).toBe('false')
  })

  it('does not crash when localStorage throws SecurityError', async () => {
    const user = userEvent.setup()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })

    renderFullApp('/')
    const toggle = screen.getByRole('button', { name: 'লো-ব্যান্ডউইথ মোড চালু বা বন্ধ করুন' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement.dataset.lowBandwidth).toBe('true')
  })

  it('preserves essential authentication and sale submission workflows when active', async () => {
    const user = userEvent.setup()
    localStorage.setItem(LOW_BANDWIDTH_STORAGE_KEY, 'true')
    storeAuthTokens({ access_token: 'mock-dev-access-token-farmer' })

    renderFullApp('/farmer/sale')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'নতুন বিক্রির তথ্য জমা দিন' }),
    ).toBeInTheDocument()
    expect(screen.getByText('লো-ব্যান্ডউইথ মোড সক্রিয়')).toBeInTheDocument()

    await screen.findByRole('option', { name: MOCK_BUYERS[0].name })
    await user.type(screen.getByLabelText('পরিমাণ (কেজি)'), '120')
    await user.type(screen.getByLabelText('দাম / কেজি (৳)'), '44')
    await user.selectOptions(screen.getByLabelText('ক্রেতা'), MOCK_BUYERS[0].id)
    await user.click(screen.getByRole('button', { name: /বিক্রির তথ্য জমা দিন/ }))

    await waitFor(() => {
      expect(window.location.pathname).toBe('/farmer/lots')
    })
  })
})
