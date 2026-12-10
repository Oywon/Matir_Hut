import { MOCK_AUDIT_CHAINS } from './mockAdminData'
import type {
  AuditEntityType,
  AuditLogRow,
  AuditVerifyResult,
  CostInputPayload,
  MarketObservationPayload,
} from './types'

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1'

function authHeaders(): Record<string, string> {
  const token = sessionStorage.getItem('access_token')
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
}

async function parseError(response: Response): Promise<string> {
  const body = await response.json().catch(() => null)
  if (typeof body?.detail === 'string') return body.detail
  if (Array.isArray(body?.detail)) {
    return body.detail.map((item: { msg?: string }) => item.msg ?? 'Validation error').join('; ')
  }
  return `অনুরোধ ব্যর্থ হয়েছে (${response.status})`
}

export async function upsertCostInput(
  payload: CostInputPayload,
): Promise<{ persistedLive: boolean; message: string }> {
  const token = sessionStorage.getItem('access_token')
  if (!token) {
    return {
      persistedLive: false,
      message: 'অ্যাডমিন লগইন না থাকায় পরিবর্তনটি সিমুলেটেড কনফিগ লগে সংরক্ষিত হয়েছে।',
    }
  }

  const response = await fetch(`${API_BASE}/admin/prices/cost-input`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  })
  if (!response.ok) throw new Error(await parseError(response))
  return {
    persistedLive: true,
    message: 'উৎপাদন ব্যয় ও মার্জিন ইনপুট সার্ভারে সংরক্ষিত এবং অডিট লগে নথিভুক্ত হয়েছে।',
  }
}

export async function createMarketObservation(
  payload: MarketObservationPayload,
): Promise<{ persistedLive: boolean; message: string }> {
  const token = sessionStorage.getItem('access_token')
  if (!token) {
    return {
      persistedLive: false,
      message: 'অ্যাডমিন লগইন না থাকায় বাজার পর্যবেক্ষণটি সিমুলেটেড লগে সংরক্ষিত হয়েছে।',
    }
  }

  const response = await fetch(`${API_BASE}/admin/prices/observations`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  })
  if (!response.ok) throw new Error(await parseError(response))
  return {
    persistedLive: true,
    message: 'বাজার পর্যবেক্ষণ সার্ভারে যুক্ত এবং অডিট লগে নথিভুক্ত হয়েছে।',
  }
}

export async function expirePendingSales(): Promise<{
  persistedLive: boolean
  expiredCount: number
}> {
  const token = sessionStorage.getItem('access_token')
  if (!token) {
    return { persistedLive: false, expiredCount: 0 }
  }
  const response = await fetch(`${API_BASE}/maintenance/transactions/expire-pending`, {
    method: 'POST',
    headers: authHeaders(),
  })
  if (!response.ok) throw new Error(await parseError(response))
  const body = (await response.json()) as { expired_count: number }
  return { persistedLive: true, expiredCount: body.expired_count }
}

function buildSimulatedVerify(
  entityType: AuditEntityType,
  entityId: string,
  simulateTamper: boolean,
  note?: string,
): AuditVerifyResult {
  const baseEvents = MOCK_AUDIT_CHAINS[entityType]
  const events = baseEvents.map((ev, index) => ({
    ...ev,
    entity_id: entityId || ev.entity_id,
    payload_valid_json: simulateTamper && index === 0 ? false : true,
  }))
  return {
    entityType,
    entityId: entityId || baseEvents[0]?.entity_id || 'sim-entity',
    chainValid: !simulateTamper,
    events,
    checkedAt: new Date().toISOString(),
    isFallback: true,
    note:
      note ??
      (simulateTamper
        ? 'টেম্পার টেস্ট সক্রিয়: প্রথম অডিট এন্ট্রির JSON/হ্যাশ অসামঞ্জস্য চিহ্নিত হয়েছে (Simulated)।'
        : 'সিমুলেটেড অডিট চেইনের সব লিংক যাচাইকৃত ও অক্ষুণ্ণ।'),
  }
}

export async function verifyAuditChain(
  entityType: AuditEntityType,
  entityId: string,
  simulateTamper = false,
): Promise<AuditVerifyResult> {
  const trimmedId = entityId.trim()
  const token = sessionStorage.getItem('access_token')

  if (!token || simulateTamper) {
    return buildSimulatedVerify(entityType, trimmedId, simulateTamper)
  }

  try {
    if (entityType === 'case') {
      const response = await fetch(
        `${API_BASE}/moderation/cases/${encodeURIComponent(trimmedId)}/evidence-package`,
        { headers: authHeaders() },
      )
      if (!response.ok) {
        return buildSimulatedVerify(
          entityType,
          trimmedId,
          false,
          `লাইভ অডিট (${response.status}) না পাওয়ায় সিমুলেটেড চেইন যাচাই দেখানো হচ্ছে।`,
        )
      }
      const pkg = (await response.json()) as {
        audit: { case_events: AuditLogRow[]; case_chain_valid: boolean }
      }
      return {
        entityType,
        entityId: trimmedId,
        chainValid: pkg.audit.case_chain_valid,
        events: pkg.audit.case_events,
        checkedAt: new Date().toISOString(),
        isFallback: false,
      }
    }

    const endpoint =
      entityType === 'transaction'
        ? `${API_BASE}/transactions/${encodeURIComponent(trimmedId)}/history`
        : `${API_BASE}/inventory/lots/${encodeURIComponent(trimmedId)}/history`

    const response = await fetch(endpoint, { headers: authHeaders() })
    if (!response.ok) {
      return buildSimulatedVerify(
        entityType,
        trimmedId,
        false,
        `লাইভ অডিট (${response.status}) না পাওয়ায় সিমুলেটেড চেইন যাচাই দেখানো হচ্ছে।`,
      )
    }
    const body = (await response.json()) as {
      events: AuditLogRow[]
      chain_valid: boolean
    }
    return {
      entityType,
      entityId: trimmedId,
      chainValid: body.chain_valid,
      events: body.events,
      checkedAt: new Date().toISOString(),
      isFallback: false,
    }
  } catch {
    return buildSimulatedVerify(
      entityType,
      trimmedId,
      false,
      'লাইভ সার্ভারের সাথে সংযোগ না হওয়ায় সিমুলেটেড চেইন যাচাই দেখানো হচ্ছে।',
    )
  }
}
