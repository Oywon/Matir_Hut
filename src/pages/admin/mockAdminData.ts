import type {
  AuditEntityType,
  AuditLogRow,
  ConfigChangeLogEntry,
  CostInputPayload,
  MarketObservationPayload,
  RadarThresholdConfig,
} from './types'

const DEMO_TIME = '2026-12-09T18:00:00Z'

export const INITIAL_COST_INPUT: CostInputPayload = {
  crop: 'onion',
  district: 'Faridpur',
  upazila: 'Faridpur Sadar',
  cost_per_kg: '35.00',
  margin_rate: '0.1500',
  range_rate: '0.0500',
  source_label: 'Simulated development example; not verified market or government data',
  simulated: true,
}

export const INITIAL_OBSERVATION_INPUT: MarketObservationPayload = {
  crop: 'onion',
  district: 'Faridpur',
  upazila: 'Faridpur Sadar',
  market: 'Faridpur Demo Market',
  price_per_kg: '45.00',
  source_label: 'Simulated development example',
  simulated: true,
}

export const INITIAL_RADAR_THRESHOLDS: RadarThresholdConfig = {
  version: 1,
  priceOutlierLowRatio: '0.50',
  priceOutlierHighRatio: '2.00',
  farmerVelocityLimit: 5,
  repeatedTermsLimit: 3,
  normalStorageDaysPlaceholder: 30,
  updatedAt: DEMO_TIME,
}

export const INITIAL_CONFIG_CHANGE_LOG: ConfigChangeLogEntry[] = [
  {
    id: 'cfg-log-1',
    kind: 'formula',
    summary: 'ফরিদপুর সদর পেঁয়াজ: ব্যয় ৳৩৫.০০/কেজি, মার্জিন ১৫%, ব্যান্ড ৫% (v1)',
    actor: 'Admin Demo (Simulated)',
    persistedLive: false,
    recordedAt: DEMO_TIME,
  },
  {
    id: 'cfg-log-2',
    kind: 'thresholds',
    summary: 'Radar পাইলট থ্রেশহোল্ড v1: outlier 0.50–2.00, velocity > 5, storage placeholder = 30 দিন',
    actor: 'System Seed (Simulated)',
    persistedLive: false,
    recordedAt: DEMO_TIME,
  },
]

export const DEMO_AUDIT_ENTITY_IDS: Record<AuditEntityType, string> = {
  transaction: 'sim-tx-9001',
  lot: 'sim-lot-501',
  case: 'sim-case-101',
}

export const MOCK_AUDIT_CHAINS: Record<AuditEntityType, AuditLogRow[]> = {
  transaction: [
    {
      id: 'aud-tx-1',
      entity_type: 'transaction',
      entity_id: 'sim-tx-9001',
      event_type: 'submitted',
      occurred_at: '2026-12-08T09:15:00Z',
      previous_hash: '',
      event_hash: '1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c',
      payload_valid_json: true,
    },
    {
      id: 'aud-tx-2',
      entity_type: 'transaction',
      entity_id: 'sim-tx-9001',
      event_type: 'confirmed',
      occurred_at: '2026-12-08T10:02:00Z',
      previous_hash: '1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c',
      event_hash: '9f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4c3b2a1f0e9d8c7b6a5f4e3d2c1b0a9f8e',
      payload_valid_json: true,
    },
  ],
  lot: [
    {
      id: 'aud-lot-1',
      entity_type: 'lot',
      entity_id: 'sim-lot-501',
      event_type: 'lot_created',
      occurred_at: '2026-12-08T10:02:01Z',
      previous_hash: '',
      event_hash: '3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b',
      payload_valid_json: true,
    },
    {
      id: 'aud-lot-2',
      entity_type: 'lot',
      entity_id: 'sim-lot-501',
      event_type: 'inventory_declared',
      occurred_at: '2026-12-08T11:20:00Z',
      previous_hash: '3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b',
      event_hash: '7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d',
      payload_valid_json: true,
    },
  ],
  case: [
    {
      id: 'aud-case-1',
      entity_type: 'case',
      entity_id: 'sim-case-101',
      event_type: 'case_opened',
      occurred_at: '2026-12-09T14:30:00Z',
      previous_hash: '',
      event_hash: '8c12f3a90e7b1124a56e98d21b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c',
      payload_valid_json: true,
    },
  ],
}
