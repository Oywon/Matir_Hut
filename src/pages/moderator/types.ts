import type { AlertLevel } from '../../components'

export type ModerationSource = 'dispute' | 'radar' | 'manual'
export type ModerationCaseStatus = 'open' | 'reviewing' | 'resolved'
export type BackendDecisionValue = 'dismissed' | 'needs_more_information' | 'upheld'
export type ModeratorActionKey = 'explained' | 'watch' | 'escalate'
export type AppealStatus = 'pending' | 'upheld' | 'rejected'
export type QueueAgeBand = 'all' | '0-24h' | '1-3d' | '4-7d' | '7d+'
export type AppealFilter = 'all' | 'pending_appeal'

export type CaseEvidenceItem = {
  id: string
  case_id: string
  submitted_by: string
  evidence_type: string
  description: string
  created_at: string
}

export type CaseAppealItem = {
  id: string
  case_id: string
  appellant_id: string
  reason: string
  status: AppealStatus
  decision_reason: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
}

export type ModerationCaseApi = {
  id: string
  transaction_id: string
  title: string
  summary: string
  source: ModerationSource
  simulated?: boolean
  status: ModerationCaseStatus
  decision: BackendDecisionValue | null
  decision_reason: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
  evidence: CaseEvidenceItem[]
  appeal: CaseAppealItem | null
}

export type RadarIndicator = {
  name: string
  value: string | number | null
  threshold: string | number | null
  fired: boolean
  evaluated: boolean
}

export type RadarFlagApi = {
  type: string
  entity_type: string
  entity_id: string
  moderation_case_id?: string | null
  alert_id?: string
  level?: AlertLevel
  upazila?: string
  created_at?: string
  status?: 'open' | 'watch' | 'escalate'
  simulated?: boolean
  sources?: string[]
  indicators?: RadarIndicator[]
  explanation: string
  requires_human_review: boolean
  observed_price_per_kg?: string | number
  reference_price_per_kg?: string | number
  transaction_count_24h?: number
  remaining_quantity_kg?: string | number
  expected_release_date?: string | null
}

export type RadarApiResponse = {
  method: string
  calibration_status: string
  flags: RadarFlagApi[]
  automated_decision: boolean
}

export type ModeratorQueueItem = {
  queueId: string
  alertId?: string
  caseId: string | null
  transactionId: string | null
  title: string
  summary: string
  source: ModerationSource
  status: ModerationCaseStatus
  alertLevel: AlertLevel
  region: string
  createdAt: string
  decision: BackendDecisionValue | null
  decisionReason: string | null
  indicators: string[]
  evidence: CaseEvidenceItem[]
  appeal: CaseAppealItem | null
  simulated: boolean
}

export type QueueFilters = {
  level: AlertLevel | 'all'
  ageBand: QueueAgeBand
  region: string
  appealFilter: AppealFilter
}

export type ModeratorQueueResult = {
  items: ModeratorQueueItem[]
  calibrationStatus: string
  method: string
  updatedAt: string
  isFallback: boolean
  fallbackReason?: string
}
