export type AdminTabKey = 'all' | 'config' | 'audit'
export type AuditEntityType = 'transaction' | 'lot' | 'case'

export type CostInputPayload = {
  crop: string
  district: string
  upazila: string
  cost_per_kg: string
  margin_rate: string
  range_rate: string
  source_label: string
  simulated: boolean
}

export type MarketObservationPayload = {
  crop: string
  district: string
  upazila: string
  market: string
  price_per_kg: string
  source_label: string
  simulated: boolean
}

export type RadarThresholdConfig = {
  version: number
  priceOutlierLowRatio: string
  priceOutlierHighRatio: string
  farmerVelocityLimit: number
  repeatedTermsLimit: number
  normalStorageDaysPlaceholder: number
  updatedAt: string
}

export type ConfigChangeLogEntry = {
  id: string
  kind: 'formula' | 'observation' | 'thresholds' | 'maintenance'
  summary: string
  actor: string
  persistedLive: boolean
  recordedAt: string
}

export type AuditLogRow = {
  id: string
  entity_type: string
  entity_id: string
  event_type: string
  occurred_at: string
  previous_hash: string
  event_hash: string
  payload_valid_json?: boolean
}

export type AuditVerifyResult = {
  entityType: AuditEntityType
  entityId: string
  chainValid: boolean
  events: AuditLogRow[]
  checkedAt: string
  isFallback: boolean
  note?: string
}
