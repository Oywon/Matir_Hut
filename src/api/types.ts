export type UserRole = 'farmer' | 'buyer' | 'moderator' | 'authority' | 'admin'

export interface User {
  id: string
  name: string
  phone: string
  role: UserRole | string
  phone_verified: boolean
  /**
   * Optional location fields: backend UserResponse does not currently return upazila/district;
   * included as optional so FairPrice handles profile location when available without fabricating it.
   */
  upazila?: string
  district?: string
}

export interface BuyerOption {
  id: string
  name: string
  role: string
}

export interface AuthResponse {
  access_token: string
  refresh_token: string
  token_type: string
  expires_in: number
  user: User
}

export interface RegistrationPendingResponse {
  verification_required: true
  phone: string
  message: string
}

export interface LoginPayload {
  phone: string
  password: string
}

export interface RegisterPayload {
  name: string
  phone: string
  password: string
  role: 'farmer' | 'buyer'
}

export interface OtpRequestPayload {
  phone: string
}

export interface OtpVerifyPayload {
  phone: string
  code: string
}

/**
 * Current backend POST /auth/phone-verification/confirm returns { phone_verified: boolean }.
 * Token fields remain optional for dev mock / test flows or future passwordless OTP login support.
 */
export interface OtpVerifyResponse {
  phone_verified: boolean
  access_token?: string
  refresh_token?: string
  token_type?: string
  expires_in?: number
  user?: User
}

export interface PasswordResetConfirmPayload {
  phone: string
  code: string
  new_password: string
}

export interface OnionTrend {
  start_date: string
  end_date: string
  price_level: 'farm_gate' | 'market' | null
  simulated: boolean
  points: { date: string; price_per_kg: string }[]
}

export interface MarketObservation {
  market: string
  price_per_kg: string
  source: string
  observed_at?: string
  simulated: boolean
}

export interface FairPriceBreakdownItem {
  name: string
  value: string | number
  source_label?: string | null
}

export interface PriceRange {
  crop: string
  district: string
  upazila: string
  minimum: string
  maximum: string
  midpoint?: string | null
  as_of?: string
  components?: Record<string, string | null>
  provenance?: { source: 'rules'; formula_version: string; data_date: string; simulated: boolean }
  offer_comparison?: { status: 'green' | 'amber' | 'red'; gap_bdt_per_ton: string }
  weighted_contributions?: { cost: string; margin: string; reference: string; cost_plus_margin: string }
  currency: string
  unit: string
  methodology: string
  uncertainty_note?: string
  inputs?: Partial<Record<'cost_per_kg' | 'margin' | 'band' | 'cost_weight' | 'market_weight' | 'local_market_median', {
    value: string | number | null
    source?: string
    sources?: string[]
  }>>
  production_cost_per_kg: string
  market_observations: MarketObservation[]
  /** Optional generic breakdown array; backend returns market_observations[] and production_cost_per_kg instead. */
  breakdown?: FairPriceBreakdownItem[]
  source_label: string
  simulated: boolean
  /** Optional alias supported when inspecting simulation status; backend uses `simulated`. */
  is_simulated?: boolean
  updated_at: string
}

export interface PriceQueryParams {
  district?: string
  upazila: string
  crop?: string
}

export interface SaleCreatePayload {
  cost_per_kg?: string
  buyer_id: string
  crop?: string
  quantity_kg: string
  price_per_kg: string
  district: string
  upazila: string
  sale_date: string
  notes?: string | null
}

export interface Transaction {
  id: string
  farmer_id: string
  /** Optional farmer display name if provided by API; backend SaleResponse returns farmer_id only. NEVER includes phone. */
  farmer_name?: string | null
  buyer_id: string
  /** Optional buyer display name if provided by API; backend SaleResponse returns buyer_id only. */
  buyer_name?: string | null
  crop: string
  quantity_kg: string
  price_per_kg: string
  district: string
  upazila: string
  sale_date: string
  status: 'pending' | 'confirmed' | 'released' | 'rejected' | 'disputed' | 'unconfirmed' | string
  notes?: string | null
  created_at: string
}

export interface ConfirmationPayload {
  confirm: boolean
  reason?: string
}

export type DeclarationPurpose = 'storage' | 'resale' | 'wholesale' | 'processing' | 'other'

export interface StockDeclaration {
  purpose: DeclarationPurpose
  storage_location: string
  expected_release_date: string
}

export interface Lot {
  id: string
  transaction_id: string
  buyer_id?: string
  crop: string
  original_quantity_kg: string
  remaining_quantity_kg: string
  purpose: DeclarationPurpose | string | null
  storage_location: string | null
  expected_release_date: string | null
  created_at?: string
}

export interface StockMovementCreate {
  resale_per_kg?: string
  movement_type: 'release' | 'loss'
  quantity_kg: string
  note?: string | null
}

export interface StockMovement {
  id: string
  lot_id: string
  actor_id: string
  movement_type: 'release' | 'loss' | string
  quantity_kg: string
  note: string | null
  created_at?: string
}

export interface StockMovementResponse {
  movement: StockMovement
  remaining_quantity_kg: string
}

export interface LotEvent {
  id: string
  entity_type?: string
  entity_id?: string
  actor_id: string | null
  actor_role?: string | null
  event_type: string
  payload_json?: string
  payload?: Record<string, unknown>
  payload_valid_json?: boolean
  previous_status?: string | null
  new_status?: string | null
  occurred_at?: string | null
  previous_hash: string
  event_hash: string
}

export interface AuditHistoryResponse {
  events: LotEvent[]
  chain_valid: boolean
}

export interface RadarFlag {
  type:
    | 'price_outlier'
    | 'high_transaction_velocity'
    | 'repeated_sale_terms'
    | 'declared_stock_past_release_date'
    | string
  entity_type: 'transaction' | 'user' | 'lot' | string
  entity_id: string
  moderation_case_id?: string | null
  explanation: string
  requires_human_review: boolean
  observed_price_per_kg?: string
  reference_price_per_kg?: string
  simulated_reference?: boolean
  transaction_count_24h?: number
  remaining_quantity_kg?: string
  expected_release_date?: string
  [key: string]: unknown
}

export interface RadarResponse {
  method: string
  calibration_status: string
  flags: RadarFlag[]
  automated_decision: boolean
}

export interface NotificationItem {
  transaction_id?: string | null
  id: string
  user_id?: string
  title: string
  message: string
  read_at: string | null
  created_at?: string
}

export type Alert =
  | ({ kind: 'radar' } & RadarFlag)
  | ({ kind: 'notification' } & NotificationItem)

export interface Appeal {
  id: string
  case_id: string
  appellant_id: string
  reason: string
  status: 'pending' | 'upheld' | 'rejected' | string
  decision_reason?: string | null
  reviewed_by?: string | null
  reviewed_at?: string | null
  created_at?: string
}

export interface AppealCreatePayload {
  reason: string
}

export interface AppealDecisionPayload {
  upheld: boolean
  reason: string
}

export interface CaseEvidence {
  id: string
  case_id: string
  submitted_by: string
  evidence_type: 'text' | 'reference' | 'file' | string
  description: string
  created_at?: string
}

export interface CaseEvidenceFile {
  id: string
  evidence_id: string
  original_filename: string
  content_type: string
  size_bytes: number
  sha256: string
  created_at?: string
}

export interface ModerationCase {
  id: string
  transaction_id: string
  title: string
  summary: string
  source: 'dispute' | 'radar' | 'manual' | string
  status: 'open' | 'reviewing' | 'resolved' | string
  decision: 'upheld' | 'dismissed' | 'needs_more_information' | string | null
  decision_reason: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
  evidence: CaseEvidence[]
  appeal: Appeal | null
}

export interface CaseCreatePayload {
  transaction_id: string
  source: 'dispute' | 'radar' | 'manual'
  title: string
  summary: string
}

export interface CaseDecisionPayload {
  decision: 'upheld' | 'dismissed' | 'needs_more_information'
  reason: string
}

export interface CaseEvidenceCreatePayload {
  evidence_type?: 'text' | 'reference'
  description: string
}

export interface EvidencePackage {
  package_version: number
  case: ModerationCase
  transaction: Transaction
  evidence: CaseEvidence[]
  evidence_files: CaseEvidenceFile[]
  appeal: Appeal | null
  audit: {
    case_events: LotEvent[]
    case_chain_valid: boolean
    transaction_events: LotEvent[]
    transaction_chain_valid: boolean
  }
  package_sha256: string
}

export interface PublicMarketGroup {
  upazila: string
  transaction_count_band: string
  average_price_per_kg: number
  total_quantity_band: string
}

export interface PublicMarketSummary {
  district: string
  crop: string
  privacy_threshold: number
  suppressed: boolean
  groups: PublicMarketGroup[]
  contribution_method: string
  source: string
}

export interface CitationExcerpt {
  id?: string
  title?: string
  source_label: string
  source_uri?: string | null
  excerpt: string
  content_sha256?: string
  synthetic?: boolean
}

export interface AssistantAnswerResponse {
  mode: string
  answer: string | null
  message: string
  evidence_count?: number
  citations: CitationExcerpt[]
}

export interface PriceInputUpsertPayload {
  crop: string
  district: string
  upazila: string
  cost_per_kg: string
  margin_rate: string
  range_rate: string
  source_label: string
  simulated?: boolean
}

export interface PriceInputResponse extends PriceInputUpsertPayload {
  id: string
  updated_at: string
}

export interface MarketObservationCreatePayload {
  crop: string
  district: string
  upazila: string
  market: string
  price_per_kg: string
  source_label: string
  simulated?: boolean
}

export interface MarketObservationResponse extends MarketObservationCreatePayload {
  id: string
  observed_at: string
}

export interface KnowledgeDocumentCreatePayload {
  title: string
  language: 'bn' | 'en'
  content: string
  source_label: string
  source_uri?: string | null
  synthetic?: boolean
}

export interface KnowledgeDocument {
  id: string
  title: string
  language: string
  content: string
  content_sha256: string
  source_label: string
  source_uri: string | null
  synthetic: boolean
  is_verified: boolean
  is_public: boolean
}

export interface BulkPreviewRowValues {
  buyer_id: string
  crop: string
  quantity_kg: string
  price_per_kg: string
  district: string
  upazila: string
  sale_date: string
  notes?: string | null
  buyer_name?: string | null
}

export interface BulkPreviewRow {
  row_number: number
  valid: boolean
  errors: string[]
  values: BulkPreviewRowValues | null
}

export interface BulkPreviewResponse {
  batch_id: string
  expires_at: string
  row_count: number
  valid_count: number
  invalid_count: number
  rows: BulkPreviewRow[]
}

export interface BulkConfirmPayload {
  batch_id: string
}

export interface BulkConfirmResponse {
  batch_id: string
  created_count: number
  invalid_count: number
  transaction_ids: string[]
  status: string
}
