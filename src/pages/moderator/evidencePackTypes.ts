import type { AlertLevel } from '../../components'
import type {
  CaseAppealItem,
  CaseEvidenceItem,
  ModerationCaseApi,
  RadarIndicator,
} from './types'

export type EvidenceFileItem = {
  id: string
  evidence_id: string
  original_filename: string
  content_type: string
  size_bytes: number
  sha256: string
  created_at: string
}

export type EvidenceFileDownloadResponse = {
  download_url: string
  expires_in_seconds: number
  filename: string
  sha256: string
}

export type AuditEventEntry = {
  id: string
  actor_id: string | null
  event_type: string
  occurred_at: string
  payload: Record<string, unknown>
  payload_valid_json: boolean
  previous_hash: string
  event_hash: string
}

export type PackageTransactionInfo = {
  id: string
  farmer_id: string
  buyer_id: string
  crop: string
  quantity_kg: string
  price_per_kg: string
  district: string
  upazila: string
  sale_date: string
  status: string
  created_at: string
}

export type EvidencePackageApi = {
  package_version: number
  case: ModerationCaseApi
  transaction: PackageTransactionInfo
  evidence: CaseEvidenceItem[]
  evidence_files: EvidenceFileItem[]
  appeal: CaseAppealItem | null
  audit: {
    case_events: AuditEventEntry[]
    case_chain_valid: boolean
    transaction_events: AuditEventEntry[]
    transaction_chain_valid: boolean
    radar_chain_valid?: boolean
  }
  radar?: {
    level: AlertLevel
    sources: string[]
    uncertainty_note: string
    checks: string[]
    indicators: RadarIndicator[]
  }
  package_sha256: string
}

export type InnocentExplanationItem = {
  id: string
  label: string
  checked: boolean
}

export type EvidencePackViewModel = {
  pkg: EvidencePackageApi
  alertLevel: AlertLevel
  indicators: string[]
  sources: string[]
  uncertaintyNotes: string[]
  dataGaps: string[]
  innocentExplanations: InnocentExplanationItem[]
  aiDraft: string
  aiDraftSimulated: boolean
  isFallback: boolean
  fallbackReason?: string
}
