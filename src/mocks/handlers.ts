import { http, HttpResponse } from 'msw'
import { formatMilliKg, parsePositiveDecimalKg, toMilliKgBigInt } from '../pages/buyer/buyerLotUtils'
import { API_BASE_URL, ENDPOINTS } from '../api/endpoints'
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
  http.get(apiUrl(ENDPOINTS.health), () => HttpResponse.json({ status: 'alive' })),
  http.get(apiUrl(ENDPOINTS.ready), () => HttpResponse.json({ status: 'ready' })),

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

  http.get(apiUrl(ENDPOINTS.notifications.list), () => HttpResponse.json(MOCK_NOTIFICATIONS)),
  http.post(apiUrl('/notifications/:notificationId/read'), ({ params }) =>
    HttpResponse.json({
      id: String(params.notificationId),
      read_at: new Date().toISOString(),
    }),
  ),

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
