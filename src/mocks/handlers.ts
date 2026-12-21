import { http, HttpResponse } from 'msw'
import Papa from 'papaparse'
import { formatMilliKg, parsePositiveDecimalKg, toMilliKgBigInt } from '../pages/buyer/buyerLotUtils'
import { API_BASE_URL, ENDPOINTS } from '../api/endpoints'
import type { BulkPreviewRow, BulkPreviewResponse } from '../api/types'
import {
  MOCK_ASSISTANT_ANSWER,
  MOCK_AUTH_RESPONSE,
  MOCK_BUYERS,
  MOCK_CASES,
  MOCK_FAIR_PRICE,
  MOCK_LOTS,
  MOCK_LOT_EVENTS,
  MOCK_NOTIFICATIONS,
  MOCK_PUBLIC_SUMMARY,
  MOCK_RADAR,
  MOCK_TRANSACTION_EVENTS,
  MOCK_TRANSACTIONS,
  MOCK_USERS,
} from './fixtures'

const apiUrl = (path: string) => `${API_BASE_URL}${path}`
const devDeclaredLots = new Map<string, (typeof MOCK_LOTS)[number]>()
const VALID_PURPOSES = new Set(['storage', 'resale', 'wholesale', 'processing', 'other'])
const devTransactionStatuses = new Map<string, string>()
const devReadNotifications = new Map<string, string>()
const devBulkBatches = new Map<string, { status: 'pending' | 'confirmed'; preview: BulkPreviewResponse }>()
const REQUIRED_BULK_HEADERS = [
  'buyer_phone',
  'crop',
  'quantity_kg',
  'price_per_kg',
  'district',
  'upazila',
  'sale_date',
] as const

async function readUploadedCsvText(file: FormDataEntryValue | null): Promise<{ size: number; text: string } | null> {
  if (!file || typeof file === 'string') return null
  if (typeof file.text === 'function') {
    return { size: file.size, text: await file.text() }
  }
  return { size: file.size, text: await new Response(file).text() }
}

function getDevMockNotifications() {
  if (import.meta.env.MODE === 'test') {
    return MOCK_NOTIFICATIONS
  }
  return MOCK_NOTIFICATIONS.map((item) => {
    const readAt = devReadNotifications.get(item.id)
    return readAt ? { ...item, read_at: readAt } : item
  })
}

function getEffectiveLots() {
  if (import.meta.env.MODE === 'test') {
    return MOCK_LOTS
  }
  return MOCK_LOTS.map((lot) => devDeclaredLots.get(lot.id) ?? lot)
}

function getDevMockTransactions() {
  if (import.meta.env.MODE === 'test') {
    return MOCK_TRANSACTIONS
  }
  return MOCK_TRANSACTIONS.map((txn) => {
    const updatedStatus = devTransactionStatuses.get(txn.id)
    return updatedStatus ? { ...txn, status: updatedStatus } : txn
  })
}

export const handlers = [
  http.get(apiUrl('/dashboard'), () => HttpResponse.json({trades:[],purchases:[],movements:[],notices:[]})),
  http.get(apiUrl(ENDPOINTS.health), () => HttpResponse.json({ status: 'alive' })),
  http.get(apiUrl(ENDPOINTS.ready), () => HttpResponse.json({ status: 'ready' })),
  http.get(apiUrl(ENDPOINTS.prices.onionTrend), () => HttpResponse.json({
    start_date: '2026-04-01',
    end_date: '2026-04-14',
    price_level: 'market',
    simulated: true,
    points: [
      { date: '2026-04-01', price_per_kg: '64.00' },
      { date: '2026-04-07', price_per_kg: '62.00' },
      { date: '2026-04-14', price_per_kg: '58.00' },
    ],
  })),

  http.post(apiUrl(ENDPOINTS.auth.login), async ({ request }) => {
    const body = (await request.json().catch(() => null)) as { phone?: string; password?: string } | null
    if (!body?.phone || !body?.password) {
      return HttpResponse.json({ detail: 'Phone number or password is incorrect' }, { status: 401 })
    }
    const normalizedPhone = body.phone.trim()
    const matchedUser =
      Object.values(MOCK_USERS).find((u) => u.phone === normalizedPhone) ?? MOCK_USERS.farmer
    return HttpResponse.json({
      ...MOCK_AUTH_RESPONSE,
      user: matchedUser,
    })
  }),

  http.post(apiUrl(ENDPOINTS.auth.register), async ({ request }) => {
    const body = (await request.json().catch(() => null)) as
      | { name?: string; phone?: string; role?: 'farmer' | 'buyer' }
      | null
    if (!body?.name || !body?.phone) {
      return HttpResponse.json({ detail: 'Invalid registration details' }, { status: 422 })
    }
    return HttpResponse.json(
      {
        ...MOCK_AUTH_RESPONSE,
        user: {
          id: 'usr-new-01',
          name: body.name,
          phone: body.phone,
          role: body.role ?? 'farmer',
          phone_verified: true,
        },
      },
      { status: 201 },
    )
  }),

  http.post(apiUrl(ENDPOINTS.auth.refresh), () => HttpResponse.json(MOCK_AUTH_RESPONSE)),
  http.post(apiUrl(ENDPOINTS.auth.logout), () => new HttpResponse(null, { status: 204 })),

  http.post(apiUrl(ENDPOINTS.auth.requestPhoneVerification), async ({ request }) => {
    const body = (await request.json().catch(() => null)) as { phone?: string } | null
    if (!body?.phone || body.phone.trim().length < 7) {
      return HttpResponse.json({ detail: 'Invalid phone number' }, { status: 422 })
    }
    return HttpResponse.json({ message: 'If verification is needed, a code will be sent.' }, { status: 202 })
  }),

  http.post(apiUrl(ENDPOINTS.auth.confirmPhoneVerification), async ({ request }) => {
    const body = (await request.json().catch(() => null)) as { phone?: string; code?: string } | null
    if (!body?.code || body.code !== '123456') {
      return HttpResponse.json({ detail: 'Verification code is invalid or expired' }, { status: 400 })
    }
    const normalizedPhone = (body.phone ?? '').trim()
    const matchedUser =
      Object.values(MOCK_USERS).find((u) => u.phone === normalizedPhone) ?? MOCK_USERS.farmer
    return HttpResponse.json({
      phone_verified: true,
      access_token: `mock-dev-access-token-${matchedUser.role}`,
      refresh_token: `mock-dev-refresh-token-${matchedUser.role}`,
      token_type: 'bearer',
      expires_in: 900,
      user: matchedUser,
    })
  }),

  http.post(apiUrl(ENDPOINTS.auth.requestPasswordReset), () =>
    HttpResponse.json(
      { message: 'If the account exists, recovery instructions will be sent.' },
      { status: 202 },
    ),
  ),

  http.post(apiUrl(ENDPOINTS.auth.confirmPasswordReset), () =>
    HttpResponse.json({ message: 'Password updated. Sign in with the new password.' }),
  ),

  http.get(apiUrl(ENDPOINTS.users.me), ({ request }) => {
    const authHeader = request.headers.get('Authorization')
    if (!authHeader) {
      return HttpResponse.json({ detail: 'Not authenticated' }, { status: 401 })
    }
    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    const roleSuffix = token.replace('mock-dev-access-token-', '')
    if (roleSuffix in MOCK_USERS) {
      return HttpResponse.json(MOCK_USERS[roleSuffix])
    }
    return HttpResponse.json(MOCK_USERS.farmer)
  }),

  http.get(apiUrl(ENDPOINTS.users.buyers), () => HttpResponse.json(MOCK_BUYERS)),

  http.get(apiUrl(ENDPOINTS.prices.fairRange), ({ request }) => {
    const url = new URL(request.url)
    const upazila = url.searchParams.get('upazila') ?? MOCK_FAIR_PRICE.upazila
    const district = url.searchParams.get('district') ?? MOCK_FAIR_PRICE.district
    if (upazila === 'Unavailable') {
      return HttpResponse.json(
        { detail: 'No price calculation inputs are available for this location' },
        { status: 404 },
      )
    }
    return HttpResponse.json({
      ...MOCK_FAIR_PRICE,
      district,
      upazila,
    })
  }),

  http.get(apiUrl(ENDPOINTS.transactions.list), () => HttpResponse.json(getDevMockTransactions())),

  http.get(apiUrl('/transactions/:transactionId/history'), ({ params }) => {
    const id = String(params.transactionId)
    return HttpResponse.json({
      events: MOCK_TRANSACTION_EVENTS[id] ?? [],
      chain_valid: true,
    })
  }),

  http.post(apiUrl(ENDPOINTS.transactions.create), async ({ request }) => {
    const body = (await request.json().catch(() => ({}))) as Record<string, string>
    return HttpResponse.json(
      {
        id: 'txn-mock-new',
        farmer_id: MOCK_USERS.farmer.id,
        buyer_id: body.buyer_id ?? MOCK_USERS.buyer.id,
        crop: body.crop ?? 'onion',
        quantity_kg: body.quantity_kg ?? '100.000',
        price_per_kg: body.price_per_kg ?? '45.00',
        district: body.district ?? 'Faridpur',
        upazila: body.upazila ?? 'Faridpur Sadar',
        sale_date: body.sale_date ?? '2026-12-04T00:00:00Z',
        status: 'pending',
        created_at: new Date().toISOString(),
      },
      { status: 201 },
    )
  }),

  http.post(apiUrl('/transactions/:transactionId/confirm'), async ({ params, request }) => {
    const body = (await request.json().catch(() => ({}))) as { confirm?: boolean; reason?: string }
    const transactionId = String(params.transactionId)
    if (body.confirm === false && !body.reason?.trim()) {
      return HttpResponse.json(
        { detail: 'A reason is required when disputing a transaction' },
        { status: 422 },
      )
    }
    const nextStatus = body.confirm ? 'confirmed' : 'disputed'
    const base = getDevMockTransactions().find((t) => t.id === transactionId) ?? MOCK_TRANSACTIONS[0]
    if (import.meta.env.MODE !== 'test') {
      if (base.status !== 'pending') {
        return HttpResponse.json(
          { detail: `Transaction is already ${base.status}` },
          { status: 409 },
        )
      }
      devTransactionStatuses.set(transactionId, nextStatus)
    }
    return HttpResponse.json({
      ...base,
      id: transactionId,
      status: nextStatus,
    })
  }),

  http.get(apiUrl(ENDPOINTS.inventory.lots), () => HttpResponse.json(getEffectiveLots())),

  http.post(apiUrl('/inventory/lots/:lotId/declaration'), async ({ params, request }) => {
    const lotId = String(params.lotId)
    const lot = getEffectiveLots().find((item) => item.id === lotId)
    if (!lot) {
      return HttpResponse.json({ detail: 'Lot not found' }, { status: 404 })
    }
    if (lot.purpose !== null) {
      return HttpResponse.json(
        { detail: 'A declaration already exists; corrections must be recorded as new audit events' },
        { status: 409 },
      )
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const purpose = typeof body.purpose === 'string' ? body.purpose : ''
    const storageLocation = typeof body.storage_location === 'string' ? body.storage_location.trim() : ''
    const expectedReleaseDate =
      typeof body.expected_release_date === 'string' ? body.expected_release_date : ''
    const todayIso = new Date().toISOString().slice(0, 10)

    if (!VALID_PURPOSES.has(purpose)) {
      return HttpResponse.json({ detail: 'Invalid declaration purpose' }, { status: 422 })
    }
    if (storageLocation.length < 2 || storageLocation.length > 160) {
      return HttpResponse.json(
        { detail: 'Storage location must be between 2 and 160 characters' },
        { status: 422 },
      )
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expectedReleaseDate) || expectedReleaseDate < todayIso) {
      return HttpResponse.json(
        { detail: 'Expected release date cannot be in the past' },
        { status: 422 },
      )
    }

    const updatedLot = {
      ...lot,
      purpose,
      storage_location: storageLocation,
      expected_release_date: `${expectedReleaseDate}T00:00:00Z`,
    }
    if (import.meta.env.MODE !== 'test') {
      devDeclaredLots.set(lotId, updatedLot)
    }
    return HttpResponse.json(updatedLot)
  }),

  http.post(apiUrl('/inventory/lots/:lotId/movements'), async ({ params, request }) => {
    const lotId = String(params.lotId)
    const lot = getEffectiveLots().find((item) => item.id === lotId)
    if (!lot) {
      return HttpResponse.json({ detail: 'Lot not found' }, { status: 404 })
    }
    if (lot.purpose === null) {
      return HttpResponse.json(
        { detail: 'Declare the lot before recording movements' },
        { status: 409 },
      )
    }

    const body = (await request.json().catch(() => ({}))) as {
      movement_type?: unknown
      quantity_kg?: unknown
      note?: unknown
    }
    const movementType = typeof body.movement_type === 'string' ? body.movement_type : ''
    const parsedQty =
      typeof body.quantity_kg === 'string' ? parsePositiveDecimalKg(body.quantity_kg) : null
    const rawNote = body.note
    if (movementType !== 'release' && movementType !== 'loss') {
      return HttpResponse.json({ detail: 'Invalid movement type' }, { status: 422 })
    }
    if (!parsedQty) {
      return HttpResponse.json({ detail: 'Movement quantity must be positive' }, { status: 422 })
    }
    if (typeof rawNote === 'string' && rawNote.length > 1000) {
      return HttpResponse.json({ detail: 'Note exceeds 1000 characters' }, { status: 422 })
    }

    const availableMilliKg = toMilliKgBigInt(lot.remaining_quantity_kg) ?? 0n
    const requestedMilliKg = toMilliKgBigInt(parsedQty) ?? 0n
    if (requestedMilliKg > availableMilliKg) {
      return HttpResponse.json(
        { detail: 'Movement quantity exceeds remaining inventory' },
        { status: 422 },
      )
    }

    const nextRemaining = formatMilliKg(availableMilliKg - requestedMilliKg)
    const normalizedNote = typeof rawNote === 'string' && rawNote.trim() ? rawNote.trim() : null

    if (import.meta.env.MODE !== 'test') {
      devDeclaredLots.set(lotId, {
        ...lot,
        remaining_quantity_kg: nextRemaining,
      })
    }

    return HttpResponse.json({
      movement: {
        id: 'mov-001',
        lot_id: lotId,
        actor_id: MOCK_USERS.buyer.id,
        movement_type: movementType,
        quantity_kg: parsedQty,
        note: normalizedNote,
        created_at: new Date().toISOString(),
      },
      remaining_quantity_kg: nextRemaining,
    })
  }),

  http.get(apiUrl('/inventory/lots/:lotId/history'), () =>
    HttpResponse.json({
      events: MOCK_LOT_EVENTS,
      chain_valid: true,
    }),
  ),

  http.get(apiUrl(ENDPOINTS.moderation.radar), () => HttpResponse.json(MOCK_RADAR)),
  http.get(apiUrl(ENDPOINTS.moderation.cases), () => HttpResponse.json(MOCK_CASES)),

  http.post(apiUrl('/moderation/cases/:caseId/decision'), async ({ params, request }) => {
    const body = (await request.json().catch(() => ({}))) as { decision?: string; reason?: string }
    return HttpResponse.json({
      ...MOCK_CASES[0],
      id: String(params.caseId),
      status: body.decision === 'needs_more_information' ? 'reviewing' : 'resolved',
      decision: body.decision ?? 'upheld',
      decision_reason: body.reason ?? 'Reviewed in dev mock',
    })
  }),

  http.post(apiUrl('/moderation/cases/:caseId/appeal'), async ({ params, request }) => {
    const body = (await request.json().catch(() => ({}))) as { reason?: string }
    return HttpResponse.json(
      {
        id: 'appeal-001',
        case_id: String(params.caseId),
        appellant_id: MOCK_USERS.buyer.id,
        reason: body.reason ?? 'Mock appeal reason',
        status: 'pending',
      },
      { status: 201 },
    )
  }),

  http.get(apiUrl(ENDPOINTS.notifications.list), () => HttpResponse.json(getDevMockNotifications())),
  http.post(apiUrl('/notifications/:notificationId/read'), ({ params }) => {
    const id = String(params.notificationId)
    const readAt = new Date().toISOString()
    if (import.meta.env.MODE !== 'test') {
      devReadNotifications.set(id, readAt)
    }
    return HttpResponse.json({
      id,
      read_at: readAt,
    })
  }),

  http.post(apiUrl(ENDPOINTS.bulkLots.preview), async ({ request }) => {
    const formData = await request.formData().catch(() => null)
    const uploaded = await readUploadedCsvText(formData?.get('file') ?? null)
    if (!uploaded) {
      return HttpResponse.json({ detail: 'CSV file is required' }, { status: 422 })
    }
    if (uploaded.size > 2_000_000) {
      return HttpResponse.json({ detail: 'CSV exceeds the 2 MB upload limit' }, { status: 413 })
    }
    const cleanText = uploaded.text.replace(/^\uFEFF/, '')
    const parsed = Papa.parse<Record<string, string>>(cleanText, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (header) => header.trim().toLowerCase(),
    })
    const fields = (parsed.meta.fields ?? []).filter(Boolean)
    if (fields.length === 0) {
      return HttpResponse.json({ detail: 'CSV header row is required' }, { status: 422 })
    }
    const missing = REQUIRED_BULK_HEADERS.filter((col) => !fields.includes(col))
    if (missing.length > 0) {
      return HttpResponse.json(
        { detail: `CSV is missing required columns: ${missing.join(', ')}` },
        { status: 422 },
      )
    }
    if (parsed.data.length === 0) {
      return HttpResponse.json({ detail: 'CSV contains no non-empty data rows' }, { status: 422 })
    }
    if (parsed.data.length > 500) {
      return HttpResponse.json({ detail: 'CSV may contain at most 500 non-empty rows' }, { status: 413 })
    }

    const seen = new Set<string>()
    const rows: BulkPreviewRow[] = parsed.data.map((rawRow, index) => {
      const rowNumber = index + 2
      const buyerPhone = (rawRow.buyer_phone ?? '').trim()
      const crop = (rawRow.crop ?? '').trim()
      const quantityRaw = (rawRow.quantity_kg ?? '').trim()
      const priceRaw = (rawRow.price_per_kg ?? '').trim()
      const district = (rawRow.district ?? '').trim()
      const upazila = (rawRow.upazila ?? '').trim()
      const saleDate = (rawRow.sale_date ?? '').trim()
      const notes = (rawRow.notes ?? '').trim() || null
      const errors: string[] = []

      const buyer =
        Object.values(MOCK_USERS).find((u) => u.role === 'buyer' && u.phone === buyerPhone) ??
        (buyerPhone === '01700000002' ? MOCK_USERS.buyer : undefined)

      if (!buyer) {
        errors.push('buyer_phone: buyer account not found')
      }
      if (crop.length < 2 || crop.length > 80) {
        errors.push('crop: must be between 2 and 80 characters')
      }
      const qtyNum = Number(quantityRaw)
      if (!/^\d+(?:\.\d{1,3})?$/.test(quantityRaw) || !Number.isFinite(qtyNum) || qtyNum <= 0) {
        errors.push('quantity_kg: must be greater than 0')
      }
      const priceNum = Number(priceRaw)
      if (!/^\d+(?:\.\d{1,2})?$/.test(priceRaw) || !Number.isFinite(priceNum) || priceNum <= 0) {
        errors.push('price_per_kg: must be greater than 0')
      }
      if (district.length < 2 || district.length > 80) {
        errors.push('district: must be between 2 and 80 characters')
      }
      if (upazila.length < 2 || upazila.length > 80) {
        errors.push('upazila: must be between 2 and 80 characters')
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(saleDate)) {
        errors.push('sale_date: invalid date format')
      }

      let values: BulkPreviewRow['values'] = null
      if (errors.length === 0 && buyer) {
        const dedupeKey = [
          buyer.id,
          crop.toLowerCase(),
          qtyNum.toString(),
          priceNum.toString(),
          district.toLowerCase(),
          upazila.toLowerCase(),
          saleDate,
        ].join('|')
        if (seen.has(dedupeKey)) {
          errors.push('duplicate: matching row already appears in this CSV')
        } else {
          seen.add(dedupeKey)
          values = {
            buyer_id: buyer.id,
            buyer_name: buyer.name,
            crop,
            quantity_kg: quantityRaw,
            price_per_kg: priceRaw,
            district,
            upazila,
            sale_date: saleDate,
            notes,
          }
        }
      }

      return {
        row_number: rowNumber,
        valid: errors.length === 0,
        errors,
        values,
      }
    })

    const validCount = rows.filter((row) => row.valid).length
    const batchId = `11111111-1111-4111-8111-${String(Date.now()).slice(-12).padStart(12, '0')}`
    const preview: BulkPreviewResponse = {
      batch_id: batchId,
      expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      row_count: rows.length,
      valid_count: validCount,
      invalid_count: rows.length - validCount,
      rows,
    }
    devBulkBatches.set(batchId, { status: 'pending', preview })
    return HttpResponse.json(preview, { status: 201 })
  }),

  http.post(apiUrl(ENDPOINTS.bulkLots.confirm), async ({ request }) => {
    const body = (await request.json().catch(() => null)) as { batch_id?: string } | null
    const batchId = body?.batch_id
    if (!batchId) {
      return HttpResponse.json({ detail: 'Bulk preview not found' }, { status: 404 })
    }
    const stored = devBulkBatches.get(batchId)
    if (!stored) {
      return HttpResponse.json({ detail: 'Bulk preview not found' }, { status: 404 })
    }
    if (stored.status !== 'pending') {
      return HttpResponse.json({ detail: 'Bulk preview has already been used' }, { status: 409 })
    }
    const validRows = stored.preview.rows.filter((row) => row.valid && row.values)
    if (validRows.length === 0) {
      return HttpResponse.json({ detail: 'Bulk preview contains no valid rows' }, { status: 409 })
    }
    stored.status = 'confirmed'
    return HttpResponse.json({
      batch_id: batchId,
      created_count: validRows.length,
      invalid_count: stored.preview.invalid_count,
      transaction_ids: validRows.map((row) => `txn-bulk-${row.row_number}`),
      status: 'pending_buyer_confirmation',
    })
  }),

  http.get(apiUrl(ENDPOINTS.publicSummary), () => HttpResponse.json(MOCK_PUBLIC_SUMMARY)),
  http.get(apiUrl(ENDPOINTS.knowledge.assistantAnswer), () =>
    HttpResponse.json(MOCK_ASSISTANT_ANSWER),
  ),
]

export const errorHandlers = {
  unauthorizedMe: http.get(apiUrl(ENDPOINTS.users.me), () =>
    HttpResponse.json({ detail: 'Not authenticated' }, { status: 401 }),
  ),
  fairPriceServerError: http.get(apiUrl(ENDPOINTS.prices.fairRange), () =>
    HttpResponse.json({ detail: 'Database is unavailable' }, { status: 503 }),
  ),
}
