import type { AlertLevel } from '../../components'
import { MOCK_MODERATOR_RESULT } from './mockModeratorData'
import type {
  BackendDecisionValue,
  CaseAppealItem,
  ModerationCaseApi,
  ModerationSource,
  ModeratorActionKey,
  ModeratorQueueItem,
  ModeratorQueueResult,
  QueueAgeBand,
  QueueFilters,
  RadarApiResponse,
  RadarFlagApi,
} from './types'

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1'

export const ACTION_TO_BACKEND_DECISION: Record<ModeratorActionKey, BackendDecisionValue> = {
  explained: 'dismissed',
  watch: 'needs_more_information',
  escalate: 'upheld',
}

export const DECISION_LABEL_BN: Record<BackendDecisionValue, string> = {
  dismissed: 'ব্যাখ্যা গৃহীত',
  needs_more_information: 'নজরদারি / আরও তথ্য প্রয়োজন',
  upheld: 'উর্ধ্বতন পর্যালোচনা',
}

export const CASE_STATUS_LABEL_BN = {
  open: 'খোলা',
  reviewing: 'পর্যালোচনাধীন',
  resolved: 'নিষ্পন্ন',
} as const

export const SOURCE_LABEL_BN: Record<ModerationSource, string> = {
  radar: 'Radar সংকেত',
  dispute: 'বিরোধ',
  manual: 'ম্যানুয়াল',
}

export const UPAZILA_LABELS_BN: Record<string, string> = {
  'Faridpur Sadar': 'ফরিদপুর সদর (Faridpur Sadar)',
  Boalmari: 'বোয়ালমারী (Boalmari)',
  Nagarkanda: 'নগরকান্দা (Nagarkanda)',
}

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

export function deriveAlertLevel(
  decision: BackendDecisionValue | null,
  indicatorCount: number,
  source: ModerationSource,
): AlertLevel {
  if (decision === 'upheld') return 'red'
  if (decision === 'dismissed') return 'green'
  if (decision === 'needs_more_information') return 'yellow'
  if (indicatorCount >= 2 || source === 'dispute') return 'orange'
  if (indicatorCount === 1) return 'yellow'
  return 'green'
}

export function formatAgeLabelBn(createdAt: string): string {
  const createdMs = new Date(createdAt).getTime()
  if (Number.isNaN(createdMs)) return 'সময় অজানা'
  const diffHours = Math.max(0, (Date.now() - createdMs) / (1000 * 60 * 60))
  if (diffHours < 24) return `${Math.max(1, Math.round(diffHours))} ঘণ্টা আগে`
  const diffDays = Math.round(diffHours / 24)
  return `${diffDays} দিন আগে`
}

export function matchesAgeBand(createdAt: string, band: QueueAgeBand): boolean {
  if (band === 'all') return true
  const createdMs = new Date(createdAt).getTime()
  if (Number.isNaN(createdMs)) return false
  const hours = (Date.now() - createdMs) / (1000 * 60 * 60)
  if (band === '0-24h') return hours <= 24
  if (band === '1-3d') return hours > 24 && hours <= 72
  if (band === '4-7d') return hours > 72 && hours <= 168
  return hours > 168
}

export function filterModeratorQueue(
  items: ModeratorQueueItem[],
  filters: QueueFilters,
): ModeratorQueueItem[] {
  return items.filter((item) => {
    if (filters.level !== 'all' && item.alertLevel !== filters.level) return false
    if (!matchesAgeBand(item.createdAt, filters.ageBand)) return false
    if (filters.region !== 'all' && item.region !== filters.region) return false
    if (filters.appealFilter === 'pending_appeal' && item.appeal?.status !== 'pending') {
      return false
    }
    return true
  })
}

export async function fetchModeratorQueue(): Promise<ModeratorQueueResult> {
  const token = sessionStorage.getItem('access_token')
  if (!token) {
    return {
      ...MOCK_MODERATOR_RESULT,
      fallbackReason:
        'মডারেটর হিসেবে লগইন করা না থাকায় সিমুলেটেড পর্যালোচনা কিউ প্রদর্শিত হচ্ছে।',
    }
  }

  try {
    const [casesRes, radarRes] = await Promise.all([
      fetch(`${API_BASE}/moderation/cases`, { headers: authHeaders() }),
      fetch(`${API_BASE}/moderation/radar`, { headers: authHeaders() }),
    ])

    if (!casesRes.ok || !radarRes.ok) {
      return {
        ...MOCK_MODERATOR_RESULT,
        fallbackReason: `লাইভ মডারেটর কিউ (${casesRes.status}/${radarRes.status}) পাওয়া না যাওয়ায় সিমুলেটেড কিউ দেখানো হচ্ছে।`,
      }
    }

    const cases = (await casesRes.json()) as ModerationCaseApi[]
    const radar = (await radarRes.json()) as RadarApiResponse

    const flagsByCaseId = new Map<string, { labels: string[]; signal?: RadarFlagApi }>()
    const unlinkedItems: ModeratorQueueItem[] = []

    for (const flag of radar.flags) {
      const labels = flag.indicators
        ? flag.indicators.filter((rule) => rule.fired).map(
            (rule) => `${rule.name}: ${rule.value} (threshold ${rule.threshold})`,
          )
        : [`${flag.type}: ${flag.explanation}`]
      if (flag.sources?.length) labels.push(flag.sources.join(' · '))
      if (flag.moderation_case_id) {
        const group = flagsByCaseId.get(flag.moderation_case_id) ?? { labels: [] }
        group.labels.push(...labels)
        if (flag.alert_id) group.signal = flag
        flagsByCaseId.set(flag.moderation_case_id, group)
      } else {
        unlinkedItems.push({
          queueId: `flag-${flag.entity_type}-${flag.entity_id}-${flag.type}`,
          alertId: flag.alert_id,
          caseId: null,
          transactionId: flag.entity_type === 'transaction' ? flag.entity_id : null,
          title: `Radar সংকেত: ${flag.type}`,
          summary: flag.explanation,
          source: 'radar',
          status: flag.status === 'escalate' ? 'resolved' : flag.status === 'watch' ? 'reviewing' : 'open',
          alertLevel: flag.level ?? deriveAlertLevel(null, 1, 'radar'),
          region: flag.upazila ?? 'Faridpur Sadar',
          createdAt: flag.created_at ?? new Date().toISOString(),
          decision: flag.status === 'escalate' ? 'upheld' : flag.status === 'watch' ? 'needs_more_information' : null,
          decisionReason: null,
          indicators: labels,
          evidence: [],
          appeal: null,
          simulated: flag.simulated ?? false,
        })
      }
    }

    const caseItems: ModeratorQueueItem[] = cases.map((c) => {
      const group = flagsByCaseId.get(c.id)
      const indicators = group?.labels ?? []
      return {
        queueId: c.id,
        caseId: c.id,
        transactionId: c.transaction_id,
        title: c.title,
        summary: c.summary,
        source: c.source,
        status: c.status,
        alertLevel: c.decision ? deriveAlertLevel(c.decision, indicators.length, c.source)
          : (group?.signal?.level ?? deriveAlertLevel(null, indicators.length, c.source)),
        region: group?.signal?.upazila ?? 'Faridpur Sadar',
        createdAt: c.created_at,
        decision: c.decision,
        decisionReason: c.decision_reason,
        indicators,
        evidence: c.evidence,
        appeal: c.appeal,
        simulated: group?.signal?.simulated ?? c.simulated ?? false,
      }
    })

    return {
      items: [...caseItems, ...unlinkedItems],
      calibrationStatus: radar.calibration_status,
      method: radar.method,
      updatedAt: new Date().toISOString(),
      isFallback: false,
    }
  } catch {
    return {
      ...MOCK_MODERATOR_RESULT,
      fallbackReason:
        'লাইভ সার্ভারের সাথে সংযোগ না হওয়ায় সিমুলেটেড মডারেটর কিউ দেখানো হচ্ছে।',
    }
  }
}

export async function openCaseFromRadar(payload: {
  transaction_id: string
  title: string
  summary: string
}): Promise<ModerationCaseApi> {
  const response = await fetch(`${API_BASE}/moderation/cases`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ ...payload, source: 'radar' }),
  })
  if (!response.ok) throw new Error(await parseError(response))
  return (await response.json()) as ModerationCaseApi
}

export async function submitCaseDecision(
  caseId: string,
  action: ModeratorActionKey,
  reason: string,
): Promise<ModerationCaseApi> {
  const response = await fetch(`${API_BASE}/moderation/cases/${encodeURIComponent(caseId)}/decision`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      decision: ACTION_TO_BACKEND_DECISION[action],
      reason: reason.trim(),
    }),
  })
  if (!response.ok) throw new Error(await parseError(response))
  return (await response.json()) as ModerationCaseApi
}

export async function submitAppealDecision(
  caseId: string,
  upheld: boolean,
  reason: string,
): Promise<CaseAppealItem> {
  const response = await fetch(
    `${API_BASE}/moderation/cases/${encodeURIComponent(caseId)}/appeal/decision`,
    {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ upheld, reason: reason.trim() }),
    },
  )
  if (!response.ok) throw new Error(await parseError(response))
  return (await response.json()) as CaseAppealItem
}

export async function submitRadarDecision(
  alertId: string,
  action: ModeratorActionKey,
  note: string,
): Promise<void> {
  const response = await fetch(`${API_BASE}/alerts/${encodeURIComponent(alertId)}/decision`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ decision: action, note: note.trim() }),
  })
  if (!response.ok) throw new Error(await parseError(response))
}
