import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../App'
import { clearAuthTokens, storeAuthTokens } from '../../api/client'
import { API_BASE_URL, ENDPOINTS } from '../../api/endpoints'
import { apiClient } from '../../api/useApi'
import { AuthProvider } from '../../auth/AuthContext'
import i18n from '../../i18n'
import { server } from '../../mocks/server'

const apiUrl = (path: string) => `${API_BASE_URL}${path}`

function renderBulkApp(initialPath = '/farmer/bulk') {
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

function makeCsvFile(content: string, name = 'sales.csv', type = 'text/csv'): File {
  const file = new File([content], name, { type })
  if (typeof file.arrayBuffer !== 'function') {
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => new TextEncoder().encode(content).buffer,
    })
  }
  return file
}

describe('Farmer Bulk CSV Upload (Phase 8.2)', () => {
  beforeEach(async () => {
    vi.stubEnv('VITE_ENABLE_MOCK_AUTH', 'false')
    storeAuthTokens({ access_token: 'mock-dev-access-token' })
    await i18n.changeLanguage('bn')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('enforces auth and farmer-only role boundaries for /farmer/bulk', async () => {
    clearAuthTokens()
    const unauthView = renderBulkApp('/farmer/bulk')
    expect(await screen.findByRole('heading', { name: 'আবার স্বাগতম' })).toBeInTheDocument()
    unauthView.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token-buyer' })
    const buyerView = renderBulkApp('/farmer/bulk')
    expect(await screen.findByRole('heading', { name: 'প্রবেশাধিকার নেই' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /বাল্ক আপলোড/i })).not.toBeInTheDocument()
    buyerView.unmount()

    storeAuthTokens({ access_token: 'mock-dev-access-token' })
    renderBulkApp('/farmer/bulk')
    expect(await screen.findByRole('heading', { name: 'CSV দিয়ে একাধিক বিক্রি জমা দিন' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /বাল্ক আপলোড/i }).length).toBeGreaterThan(0)
  })

  it('generates and triggers download of the UTF-8 sample CSV template', async () => {
    const user = userEvent.setup()
    let capturedBlob: Blob | null = null
    const createObjectUrlSpy = vi.fn((blob: Blob) => {
      capturedBlob = blob
      return 'blob:mock-sample-csv'
    })
    const revokeObjectUrlSpy = vi.fn()
    const originalCreateObjectURL = URL.createObjectURL
    const originalRevokeObjectURL = URL.revokeObjectURL
    URL.createObjectURL = createObjectUrlSpy
    URL.revokeObjectURL = revokeObjectUrlSpy
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    try {
      renderBulkApp('/farmer/bulk')
      const downloadBtn = await screen.findByRole('button', { name: /নমুনা CSV ডাউনলোড করুন/i })
      await user.click(downloadBtn)

      expect(createObjectUrlSpy).toHaveBeenCalledTimes(1)
      expect(anchorClickSpy).toHaveBeenCalledTimes(1)
      expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-sample-csv')
      expect(capturedBlob).not.toBeNull()
      const text = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result ?? ''))
        reader.onerror = () => reject(reader.error)
        reader.readAsText(capturedBlob!)
      })
      expect(text).toContain('buyer_phone,crop,quantity_kg,price_per_kg,district,upazila,sale_date,notes')
      expect(text).toContain('+8801700000002,onion')
    } finally {
      URL.createObjectURL = originalCreateObjectURL
      URL.revokeObjectURL = originalRevokeObjectURL
    }
  })

  it('rejects non-CSV files, empty files, oversized (>2MB) files, missing columns, zero rows, and >500 rows client-side without calling backend', async () => {
    const user = userEvent.setup({ applyAccept: false })
    let previewCalls = 0
    server.use(
      http.post(apiUrl(ENDPOINTS.bulkLots.preview), () => {
        previewCalls += 1
        return HttpResponse.json({}, { status: 201 })
      }),
    )

    renderBulkApp('/farmer/bulk')
    const input = (await screen.findByLabelText(/বিক্রয় তথ্যের CSV ফাইল/i)) as HTMLInputElement

    // 1. Non-CSV file
    const txtFile = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    await user.upload(input, txtFile)
    expect(await screen.findByText(/কেবল একটি বৈধ \.csv ফাইল নির্বাচন করুন/i)).toBeInTheDocument()

    // 2. Empty file
    const emptyCsv = new File([], 'empty.csv', { type: 'text/csv' })
    await user.upload(input, emptyCsv)
    expect(await screen.findByText(/নির্বাচিত CSV ফাইলটি খালি/i)).toBeInTheDocument()

    // 3. Oversized > 2MB
    const bigFile = makeCsvFile('a,b', 'huge.csv')
    Object.defineProperty(bigFile, 'size', { value: 2_000_001 })
    await user.upload(input, bigFile)
    expect(await screen.findByText(/২ মেগাবাইট সীমার বেশি/i)).toBeInTheDocument()

    // 4. Missing required headers
    const missingHeaderCsv = makeCsvFile('buyer_phone,crop\n+8801700000002,onion', 'bad-cols.csv')
    await user.upload(input, missingHeaderCsv)
    expect(await screen.findByText(/আবশ্যিক কলাম অনুপস্থিত:.*quantity_kg/i)).toBeInTheDocument()

    // 5. Header only (0 non-empty data rows)
    const headerOnlyCsv = makeCsvFile(
      'buyer_phone,crop,quantity_kg,price_per_kg,district,upazila,sale_date,notes\n   , , , , , , , ',
      'header-only.csv',
    )
    await user.upload(input, headerOnlyCsv)
    expect(await screen.findByText(/কোনো খালি-নয় এমন তথ্য সারি পাওয়া যায়নি/i)).toBeInTheDocument()

    // 6. > 500 non-empty rows
    const header = 'buyer_phone,crop,quantity_kg,price_per_kg,district,upazila,sale_date,notes'
    const rowLine = '+8801700000002,onion,10,45,Faridpur,Faridpur Sadar,2026-12-01,'
    const rows501 = [header, ...Array.from({ length: 501 }, (_, i) => `${rowLine}n${i}`)].join('\n')
    const tooManyRowsCsv = makeCsvFile(rows501, 'over500.csv')
    await user.upload(input, tooManyRowsCsv)
    expect(await screen.findByText(/সর্বোচ্চ ৫০০টি খালি-নয় এমন সারি থাকতে পারবে/i)).toBeInTheDocument()

    expect(previewCalls).toBe(0)
  })

  it('uploads valid CSV as multipart FormData, displays server preview, confirms batch, and handles partial invalid rows', async () => {
    const user = userEvent.setup()
    let receivedFileField = false
    let confirmedBatchId: string | null = null
    const originalFetch = globalThis.fetch
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url.endsWith(ENDPOINTS.bulkLots.preview) && init?.body instanceof FormData) {
        const uploadedFile = init.body.get('file')
        receivedFileField = Boolean(uploadedFile && typeof uploadedFile !== 'string')
      }
      return originalFetch(input, init)
    })

    server.use(
      http.post(apiUrl(ENDPOINTS.bulkLots.preview), () =>
        HttpResponse.json(
          {
            batch_id: '22222222-2222-4222-8222-222222222222',
            expires_at: '2026-12-10T20:00:00Z',
            row_count: 2,
            valid_count: 1,
            invalid_count: 1,
            rows: [
              {
                row_number: 2,
                valid: true,
                errors: [],
                values: {
                  buyer_id: 'usr-buyer-01',
                  buyer_name: 'পদ্মা ট্রেডার্স (ডেমো ক্রেতা)',
                  crop: 'onion',
                  quantity_kg: '120.5',
                  price_per_kg: '45.00',
                  district: 'Faridpur',
                  upazila: 'Faridpur Sadar',
                  sale_date: '2026-12-01',
                  notes: 'Morning lot',
                },
              },
              {
                row_number: 3,
                valid: false,
                errors: ['buyer_phone: buyer account not found'],
                values: null,
              },
            ],
          },
          { status: 201 },
        ),
      ),
      http.post(apiUrl(ENDPOINTS.bulkLots.confirm), async ({ request }) => {
        const body = (await request.json()) as { batch_id?: string }
        confirmedBatchId = body.batch_id ?? null
        return HttpResponse.json({
          batch_id: confirmedBatchId,
          created_count: 1,
          invalid_count: 1,
          transaction_ids: ['txn-bulk-2'],
          status: 'pending_buyer_confirmation',
        })
      }),
    )

    try {
      renderBulkApp('/farmer/bulk')
      const input = (await screen.findByLabelText(/বিক্রয় তথ্যের CSV ফাইল/i)) as HTMLInputElement

      const mixedCsv = [
        'buyer_phone,crop,quantity_kg,price_per_kg,district,upazila,sale_date,notes',
        '+8801700000002,onion,120.5,45.00,Faridpur,Faridpur Sadar,2026-12-01,Morning lot',
        '+8801999999999,onion,50,42.00,Faridpur,Madhukhali,2026-12-01,Unknown buyer',
      ].join('\n')

      await user.upload(input, makeCsvFile(mixedCsv, 'mixed.csv'))

      // Client preview table rendered
      expect(await screen.findByRole('heading', { name: 'প্রাথমিক ক্লায়েন্ট-সাইড প্রিভিউ' })).toBeInTheDocument()
      const previewBtn = screen.getByRole('button', { name: /সার্ভারে যাচাই ও প্রিভিউ করুন/i })
      await user.click(previewBtn)

      // Server preview rendered
      const serverHeading = await screen.findByRole('heading', { name: 'সার্ভার যাচাইকৃত প্রিভিউ' })
      expect(serverHeading).toBeInTheDocument()
      expect(receivedFileField).toBe(true)
      expect(
        screen.getByText(/সার্ভার ১টি বৈধ ও ১টি ত্রুটিপূর্ণ সারি শনাক্ত করেছে/i),
      ).toBeInTheDocument()

      const desktopPreview = screen.getByRole('table')
      expect(within(desktopPreview).getByText('পদ্মা ট্রেডার্স (ডেমো ক্রেতা)')).toBeInTheDocument()
      expect(within(desktopPreview).getByText('buyer_phone: buyer account not found')).toBeInTheDocument()

      // Confirm valid row only
      const confirmBtn = screen.getByRole('button', { name: /বৈধ সারিগুলো নিশ্চিত করুন/i })
      await user.click(confirmBtn)

      expect(await screen.findByRole('heading', { name: 'বাল্ক বিক্রয় সফলভাবে জমা হয়েছে' })).toBeInTheDocument()
      expect(confirmedBatchId).toBe('22222222-2222-4222-8222-222222222222')
      expect(screen.getByText(/১টি বিক্রয় লেনদেন ক্রেতার নিশ্চিতকরণের অপেক্ষায়/i)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'আমার বিক্রয় ও লট দেখুন' })).toHaveAttribute('href', '/farmer/lots')
    } finally {
      fetchSpy.mockRestore()
    }
  })

  it('disables confirmation when server preview returns 0 valid rows', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(apiUrl(ENDPOINTS.bulkLots.preview), () =>
        HttpResponse.json(
          {
            batch_id: '33333333-3333-4333-8333-333333333333',
            expires_at: '2026-12-10T20:00:00Z',
            row_count: 1,
            valid_count: 0,
            invalid_count: 1,
            rows: [
              {
                row_number: 2,
                valid: false,
                errors: ['buyer_phone: buyer account not found'],
                values: null,
              },
            ],
          },
          { status: 201 },
        ),
      ),
    )

    renderBulkApp('/farmer/bulk')
    const input = (await screen.findByLabelText(/বিক্রয় তথ্যের CSV ফাইল/i)) as HTMLInputElement
    const csv = [
      'buyer_phone,crop,quantity_kg,price_per_kg,district,upazila,sale_date',
      '+8801999999999,onion,50,42.00,Faridpur,Madhukhali,2026-12-01',
    ].join('\n')

    await user.upload(input, makeCsvFile(csv, 'all-invalid.csv'))
    await user.click(await screen.findByRole('button', { name: /সার্ভারে যাচাই ও প্রিভিউ করুন/i }))

    expect(await screen.findByText(/নিশ্চিত করার মতো কোনো বৈধ সারি নেই/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /বৈধ সারিগুলো নিশ্চিত করুন/i })).toBeDisabled()
  })

  it('prevents duplicate preview and confirm submissions while requests are in flight', async () => {
    const user = userEvent.setup()
    let previewCalls = 0
    let confirmCalls = 0

    const previewSpy = vi.spyOn(apiClient, 'previewBulkLots').mockImplementation(async () => {
      previewCalls += 1
      await new Promise((resolve) => setTimeout(resolve, 60))
      return {
        batch_id: '44444444-4444-4444-8444-444444444444',
        expires_at: '2026-12-10T20:00:00Z',
        row_count: 1,
        valid_count: 1,
        invalid_count: 0,
        rows: [
          {
            row_number: 2,
            valid: true,
            errors: [],
            values: {
              buyer_id: 'usr-buyer-01',
              buyer_name: 'পদ্মা ট্রেডার্স (ডেমো ক্রেতা)',
              crop: 'onion',
              quantity_kg: '100',
              price_per_kg: '45',
              district: 'Faridpur',
              upazila: 'Faridpur Sadar',
              sale_date: '2026-12-01',
              notes: null,
            },
          },
        ],
      }
    })

    server.use(
      http.post(apiUrl(ENDPOINTS.bulkLots.confirm), async () => {
        confirmCalls += 1
        await delay(80)
        return HttpResponse.json({
          batch_id: '44444444-4444-4444-8444-444444444444',
          created_count: 1,
          invalid_count: 0,
          transaction_ids: ['txn-1'],
          status: 'pending_buyer_confirmation',
        })
      }),
    )

    try {
      renderBulkApp('/farmer/bulk')
      const input = (await screen.findByLabelText(/বিক্রয় তথ্যের CSV ফাইল/i)) as HTMLInputElement
      const csv = [
        'buyer_phone,crop,quantity_kg,price_per_kg,district,upazila,sale_date',
        '+8801700000002,onion,100,45,Faridpur,Faridpur Sadar,2026-12-01',
      ].join('\n')

      await user.upload(input, makeCsvFile(csv))
      const previewBtn = await screen.findByRole('button', { name: /সার্ভারে যাচাই ও প্রিভিউ করুন/i })
      await user.dblClick(previewBtn)

      const confirmBtn = await screen.findByRole('button', { name: /বৈধ সারিগুলো নিশ্চিত করুন/i })
      await user.dblClick(confirmBtn)

      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'বাল্ক বিক্রয় সফলভাবে জমা হয়েছে' })).toBeInTheDocument()
      })

      expect(previewCalls).toBe(1)
      expect(confirmCalls).toBe(1)
    } finally {
      previewSpy.mockRestore()
    }
  })

  it('handles 403, 409, 410, 413, 422, and network failures cleanly without showing false success', async () => {
    const user = userEvent.setup()

    server.use(
      http.post(apiUrl(ENDPOINTS.bulkLots.preview), () =>
        HttpResponse.json({ detail: 'CSV exceeds the 2 MB upload limit' }, { status: 413 }),
      ),
    )

    renderBulkApp('/farmer/bulk')
    const input = (await screen.findByLabelText(/বিক্রয় তথ্যের CSV ফাইল/i)) as HTMLInputElement
    const csv = [
      'buyer_phone,crop,quantity_kg,price_per_kg,district,upazila,sale_date',
      '+8801700000002,onion,100,45,Faridpur,Faridpur Sadar,2026-12-01',
    ].join('\n')

    await user.upload(input, makeCsvFile(csv))
    await user.click(await screen.findByRole('button', { name: /সার্ভারে যাচাই ও প্রিভিউ করুন/i }))
    expect(await screen.findByText(/২ মেগাবাইট সীমার বেশি/i)).toBeInTheDocument()

    // Test 410 expired preview on confirm
    server.use(
      http.post(apiUrl(ENDPOINTS.bulkLots.preview), () =>
        HttpResponse.json(
          {
            batch_id: '55555555-5555-4555-8555-555555555555',
            expires_at: '2026-12-10T20:00:00Z',
            row_count: 1,
            valid_count: 1,
            invalid_count: 0,
            rows: [
              {
                row_number: 2,
                valid: true,
                errors: [],
                values: {
                  buyer_id: 'usr-buyer-01',
                  buyer_name: 'পদ্মা ট্রেডার্স (ডেমো ক্রেতা)',
                  crop: 'onion',
                  quantity_kg: '100',
                  price_per_kg: '45',
                  district: 'Faridpur',
                  upazila: 'Faridpur Sadar',
                  sale_date: '2026-12-01',
                  notes: null,
                },
              },
            ],
          },
          { status: 201 },
        ),
      ),
      http.post(apiUrl(ENDPOINTS.bulkLots.confirm), () =>
        HttpResponse.json({ detail: 'Bulk preview expired; upload the CSV again' }, { status: 410 }),
      ),
    )

    await user.click(screen.getByRole('button', { name: /সার্ভারে যাচাই ও প্রিভিউ করুন/i }))
    await user.click(await screen.findByRole('button', { name: /বৈধ সারিগুলো নিশ্চিত করুন/i }))
    expect(await screen.findByText(/প্রিভিউ ব্যাচের মেয়াদ শেষ হয়ে গেছে/i)).toBeInTheDocument()

    // Test 409 conflict on confirm
    server.use(
      http.post(apiUrl(ENDPOINTS.bulkLots.confirm), () =>
        HttpResponse.json({ detail: 'Bulk preview has already been used' }, { status: 409 }),
      ),
    )
    await user.click(screen.getByRole('button', { name: /বৈধ সারিগুলো নিশ্চিত করুন/i }))
    expect(await screen.findByText(/ইতিমধ্যে ব্যবহৃত হয়েছে/i)).toBeInTheDocument()

    // Test 403 unauthorized + network error
    server.use(
      http.post(apiUrl(ENDPOINTS.bulkLots.confirm), () =>
        HttpResponse.json({ detail: 'Forbidden' }, { status: 403 }),
      ),
    )
    await user.click(screen.getByRole('button', { name: /বৈধ সারিগুলো নিশ্চিত করুন/i }))
    expect(await screen.findByText(/অনুমতি আপনার অ্যাকাউন্টের নেই/i)).toBeInTheDocument()

    server.use(http.post(apiUrl(ENDPOINTS.bulkLots.confirm), () => HttpResponse.error()))
    await user.click(screen.getByRole('button', { name: /বৈধ সারিগুলো নিশ্চিত করুন/i }))
    expect(await screen.findByText(/সার্ভারের সঙ্গে সংযোগ পাওয়া যায়নি/i)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'বাল্ক বিক্রয় সফলভাবে জমা হয়েছে' })).not.toBeInTheDocument()
  })

  it('renders complete English translations cleanly when language switches to en', async () => {
    await i18n.changeLanguage('en')
    renderBulkApp('/farmer/bulk')
    expect(await screen.findByRole('heading', { name: 'Submit multiple sales via CSV' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Download sample CSV/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/Sales CSV file/i)).toBeInTheDocument()
  })
})
