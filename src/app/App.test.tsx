import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import App from '../App'
import { API_BASE_URL, ENDPOINTS } from '../api/endpoints'
import i18n, { LANGUAGE_STORAGE_KEY } from '../i18n'
import { server } from '../mocks/server'

function renderApp(initialPath = '/') {
  window.history.pushState({}, '', initialPath)
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  )
}

describe('SwachchhoHat App foundation', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('bn')
  })

  it('renders the application with Bangla as default language and the Matir Hut logo', () => {
    renderApp('/')

    const header = screen.getByRole('banner')
    const brand = within(header).getByRole('link', { name: 'মাটির হাট · Matir Hut' })
    expect(brand).toHaveAttribute('href', '/')
    expect(brand.querySelector('img')).toHaveAttribute('src', '/matir-hut-logo.png')
    expect(i18n.language).toBe('bn')
    expect(document.documentElement.lang).toBe('bn')
    expect(screen.getByRole('note')).toHaveTextContent('সিমুলেটেড / ডেমো তথ্য')
  })

  it('provides basic primary navigation links and language toggle with persistence', async () => {
    const user = userEvent.setup()
    renderApp('/')

    const nav = screen.getByRole('navigation', { name: 'Primary navigation' })
    expect(nav).toHaveTextContent('মূল পাতা')
    expect(nav).toHaveTextContent('বাজারদর')
    expect(nav).toHaveTextContent('সর্বজনীন সারসংক্ষেপ')
    expect(nav).toHaveTextContent('তথ্য ও সহায়িকা')

    const enButton = screen.getAllByRole('button', { name: 'EN' })[0]
    await user.click(enButton)

    await waitFor(() => {
      expect(i18n.language).toBe('en')
      expect(document.documentElement.lang).toBe('en')
      expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en')
      expect(nav).toHaveTextContent('Market prices')
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Fair prices for farmers')
    })
  })

  it('shows the uploaded farmer photo and the labeled Faridpur onion price chart on the homepage', async () => {
    renderApp('/')

    const hero = screen.getByRole('article', { name: 'পেঁয়াজের দাম · গত ১৪ দিন' })
    const chart = within(hero)
    expect(chart.getByRole('img', { name: 'খড়ের টুপি পরা একজন হাসিমুখের কৃষকের হাতে লাল পেঁয়াজ' }))
      .toHaveAttribute('src', '/onion-farmer.jpg')
    expect(await chart.findByText(/সিমুলেটেড তথ্য/)).toBeInTheDocument()
    expect(chart.getByRole('img', { name: 'প্রতি কেজি পেঁয়াজের দাম ৳৬৪ থেকে ৳৫৮ হয়েছে।' })
      .querySelectorAll('circle')).toHaveLength(3)
    expect(chart.getByRole('link', { name: 'বাজারদর দেখুন' })).toHaveAttribute('href', '/market?demo=1')
  })

  it('shows 14 visibly labeled demo prices even when the market API is unavailable', () => {
    server.use(http.get(`${API_BASE_URL}${ENDPOINTS.prices.onionTrend}`,
      () => new HttpResponse(null, { status: 503 })))
    renderApp('/')

    const hero = within(screen.getByRole('article', { name: 'পেঁয়াজের দাম · গত ১৪ দিন' }))
    expect(hero.getByText(/ডেমো দাম/)).toBeInTheDocument()
    expect(hero.getByRole('img', { name: 'প্রতি কেজি পেঁয়াজের দাম ৳৬৪ থেকে ৳৫৮ হয়েছে।' })
      .querySelectorAll('circle')).toHaveLength(14)
  })

  it('renders unfinished placeholder route /docs with Bangla "শীঘ্রই আসছে"', async () => {
    renderApp('/docs')

    expect(await screen.findByText('শীঘ্রই আসছে')).toBeInTheDocument()
  })

  it('redirects unauthenticated users from protected role routes to /login and unknown paths to /', async () => {
    const unauthView = renderApp('/farmer/sale')
    expect(await screen.findByRole('heading', { name: 'আবার স্বাগতম' })).toBeInTheDocument()
    unauthView.unmount()

    renderApp('/nonexistent-route-xyz')
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('কৃষকের ন্যায্য দাম')
  })
})
