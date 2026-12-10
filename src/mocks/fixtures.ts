import type {
  AssistantAnswerResponse,
  AuthResponse,
  BuyerOption,
  Lot,
  LotEvent,
  ModerationCase,
  NotificationItem,
  PriceRange,
  PublicMarketSummary,
  RadarResponse,
  Transaction,
  User,
} from '../api/types'

export const MOCK_USERS: Record<string, User> = {
  farmer: {
    id: 'usr-farmer-01',
    name: 'মোঃ রহিম উদ্দিন (ডেমো কৃষক)',
    phone: '+8801700000001',
    role: 'farmer',
    phone_verified: true,
    upazila: 'Faridpur Sadar',
    district: 'Faridpur',
  },
  buyer: {
    id: 'usr-buyer-01',
    name: 'পদ্মা ট্রেডার্স (ডেমো ক্রেতা)',
    phone: '+8801700000002',
    role: 'buyer',
    phone_verified: true,
  },
  moderator: {
    id: 'usr-moderator-01',
    name: 'ফাতেমা খাতুন (ডেমো মডারেটর)',
    phone: '+8801700000003',
    role: 'moderator',
    phone_verified: true,
  },
  authority: {
    id: 'usr-authority-01',
    name: 'কৃষি বিপণন পর্যবেক্ষক (ডেমো)',
    phone: '+8801700000004',
    role: 'authority',
    phone_verified: true,
  },
  admin: {
    id: 'usr-admin-01',
    name: 'সিস্টেম অ্যাডমিন (ডেমো)',
    phone: '+8801700000005',
    role: 'admin',
    phone_verified: true,
  },
}

export const MOCK_AUTH_RESPONSE: AuthResponse = {
  access_token: 'mock-dev-access-token',
  refresh_token: 'mock-dev-refresh-token-do-not-use-in-production',
  token_type: 'bearer',
  expires_in: 900,
  user: MOCK_USERS.farmer,
}

export const MOCK_BUYERS: BuyerOption[] = [
  { id: 'usr-buyer-01', name: 'পদ্মা ট্রেডার্স (ডেমো ক্রেতা)', role: 'buyer' },
  { id: 'usr-buyer-02', name: 'মধুখালী আড়ত (ডেমো)', role: 'buyer' },
]

export const MOCK_FAIR_PRICE: PriceRange = {
  crop: 'onion',
  district: 'Faridpur',
  upazila: 'Faridpur Sadar',
  minimum: '41.80',
  maximum: '46.20',
  currency: 'BDT',
  unit: 'kg',
  methodology:
    'Production cost × (1 + configured margin), with a configured symmetric range. This is guidance, not a validated or mandatory price.',
  production_cost_per_kg: '40.00',
  market_observations: [
    {
      market: 'কানাইপুর হাট (সিমুলেটেড)',
      price_per_kg: '44.50',
      source: 'Simulated pilot observation',
      observed_at: '2026-12-01T08:00:00Z',
      simulated: true,
    },
    {
      market: 'ফরিদপুর সদর পাইকারি বাজার (সিমুলেটেড)',
      price_per_kg: '45.00',
      source: 'Simulated pilot observation',
      observed_at: '2026-12-01T10:30:00Z',
      simulated: true,
    },
  ],
  source_label: 'Simulated Faridpur pilot cost model',
  simulated: true,
  updated_at: '2026-12-01T12:00:00Z',
}

export const MOCK_TRANSACTIONS: Transaction[] = [
  {
    id: 'txn-001',
    farmer_id: 'usr-farmer-01',
    farmer_name: 'মোঃ রহিম উদ্দিন (ডেমো কৃষক)',
    buyer_id: 'usr-buyer-01',
    crop: 'onion',
    quantity_kg: '250.000',
    price_per_kg: '45.00',
    district: 'Faridpur',
    upazila: 'Faridpur Sadar',
    sale_date: '2026-12-01T00:00:00Z',
    status: 'pending',
    created_at: '2026-12-01T09:00:00Z',
  },
  {
    id: 'txn-002',
    farmer_id: 'usr-farmer-01',
    farmer_name: 'মোঃ রহিম উদ্দিন (ডেমো কৃষক)',
    buyer_id: 'usr-buyer-01',
    crop: 'onion',
    quantity_kg: '500.000',
    price_per_kg: '44.00',
    district: 'Faridpur',
    upazila: 'Faridpur Sadar',
    sale_date: '2026-11-28T00:00:00Z',
    status: 'confirmed',
    created_at: '2026-11-28T11:15:00Z',
  },
]

export const MOCK_LOTS: Lot[] = [
  {
    id: 'lot-001',
    transaction_id: 'txn-002',
    buyer_id: 'usr-buyer-01',
    crop: 'onion',
    original_quantity_kg: '500.000',
    remaining_quantity_kg: '380.000',
    purpose: 'storage',
    storage_location: 'কানাইপুর গুদাম ঘর-২',
    expected_release_date: '2026-12-20T00:00:00Z',
    created_at: '2026-11-28T11:20:00Z',
  },
  {
    id: 'lot-002',
    transaction_id: 'txn-001',
    buyer_id: 'usr-buyer-01',
    crop: 'onion',
    original_quantity_kg: '250.000',
    remaining_quantity_kg: '250.000',
    purpose: null,
    storage_location: null,
    expected_release_date: null,
    created_at: '2026-12-01T09:15:00Z',
  },
]

export const MOCK_LOT_EVENTS: LotEvent[] = [
  {
    id: 'evt-001',
    entity_type: 'lot',
    entity_id: 'lot-001',
    actor_id: 'usr-buyer-01',
    event_type: 'verified_lot_created',
    payload_json: '{"transaction_id":"txn-002","quantity_kg":"500.000"}',
    occurred_at: '2026-11-28T11:20:00Z',
    previous_hash: '00000000000000000000000000000000',
    event_hash: 'mockhash001',
  },
]

export const MOCK_TRANSACTION_EVENTS: Record<string, LotEvent[]> = {
  'txn-001': [
    {
      id: 'txn-evt-001',
      entity_type: 'transaction',
      entity_id: 'txn-001',
      actor_id: 'usr-farmer-01',
      event_type: 'submitted',
      payload_json: '{"crop":"onion","quantity_kg":"250.000","price_per_kg":"45.00","status":"pending"}',
      occurred_at: '2026-12-01T09:00:00Z',
      previous_hash: '',
      event_hash: 'mocktxnhash001',
    },
  ],
  'txn-002': [
    {
      id: 'txn-evt-002a',
      entity_type: 'transaction',
      entity_id: 'txn-002',
      actor_id: 'usr-farmer-01',
      event_type: 'submitted',
      payload_json: '{"crop":"onion","quantity_kg":"500.000","price_per_kg":"44.00"}',
      occurred_at: '2026-11-28T11:15:00Z',
      previous_hash: '',
      event_hash: 'mocktxnhash002a',
    },
    {
      id: 'txn-evt-002b',
      entity_type: 'transaction',
      entity_id: 'txn-002',
      actor_id: 'usr-buyer-01',
      event_type: 'buyer_confirmed',
      payload_json: '{"status":"confirmed"}',
      occurred_at: '2026-11-28T11:20:00Z',
      previous_hash: 'mocktxnhash002a',
      event_hash: 'mocktxnhash002b',
    },
  ],
}

export const MOCK_RADAR: RadarResponse = {
  method:
    'fixed pilot price multipliers, 24-hour transaction velocity and repeated-term counts, and declared stock release dates',
  calibration_status: 'heuristic thresholds; not statistically validated',
  automated_decision: false,
  flags: [
    {
      type: 'price_outlier',
      entity_type: 'transaction',
      entity_id: 'txn-001',
      moderation_case_id: null,
      explanation:
        'Reported price is below 50% or above 200% of the configured cost-plus-margin reference.',
      observed_price_per_kg: '95.00',
      reference_price_per_kg: '44.00',
      simulated_reference: true,
      requires_human_review: true,
    },
  ],
}

export const MOCK_CASES: ModerationCase[] = [
  {
    id: 'case-001',
    transaction_id: 'txn-001',
    title: 'দামের অসামঞ্জস্য পর্যালোচনা (ডেমো)',
    summary: 'পাইলট রেফারেন্স মূল্যের তুলনায় বেশি দাম রিপোর্ট হওয়ায় মানব পর্যালোচনা খোলা হয়েছে।',
    source: 'radar',
    status: 'open',
    decision: null,
    decision_reason: null,
    reviewed_by: null,
    reviewed_at: null,
    created_at: '2026-12-01T13:00:00Z',
    evidence: [],
    appeal: null,
  },
]

export const MOCK_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-001',
    title: 'Sale confirmation requested',
    message: 'Farmer submitted sale txn-001 for buyer confirmation.',
    read_at: null,
    created_at: '2026-12-01T09:05:00Z',
  },
]

export const MOCK_PUBLIC_SUMMARY: PublicMarketSummary = {
  district: 'Faridpur',
  crop: 'onion',
  privacy_threshold: 5,
  suppressed: false,
  groups: [
    {
      upazila: 'Faridpur Sadar',
      transaction_count_band: '5-9',
      average_price_per_kg: 45,
      total_quantity_band: '800-899 kg',
    },
  ],
  contribution_method: 'Earliest confirmed sale per farmer and upazila; quantity capped at 1000 kg per farmer',
  source: 'Buyer-confirmed farmer contributions; not an official market survey',
}

export const MOCK_ASSISTANT_ANSWER: AssistantAnswerResponse = {
  mode: 'retrieval_only',
  answer: null,
  message: 'Review these source excerpts; no language model generated an answer.',
  evidence_count: 1,
  citations: [
    {
      id: 'doc-001',
      title: 'ফরিদপুর পেঁয়াজ পাইলট ব্যয় নির্দেশিকা (সিমুলেটেড)',
      source_label: 'SwachchhoHat Demo Knowledge Base',
      source_uri: 'https://example.invalid/pilot-guide',
      excerpt: 'ন্যায্য দামের পরিসীমা উৎপাদন ব্যয় ও নির্ধারিত মার্জিনের ওপর ভিত্তি করে হিসাব করা হয়।',
      synthetic: true,
    },
  ],
}
