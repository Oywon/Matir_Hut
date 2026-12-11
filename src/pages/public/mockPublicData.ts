import type { PriceRangeApiResponse, PublicMarketSummaryResponse } from './types'

export const FARIDPUR_UPAZILAS = [
  { value: 'Faridpur Sadar', label: 'ফরিদপুর সদর (Faridpur Sadar)' },
  { value: 'Boalmari', label: 'বোয়ালমারী (Boalmari)' },
  { value: 'Nagarkanda', label: 'নগরকান্দা (Nagarkanda)' },
] as const

const MOCK_UPDATED_AT = '2026-12-09T18:00:00Z'

export const MOCK_FAIR_RANGE_BY_UPAZILA: Record<string, PriceRangeApiResponse> = {
  'Faridpur Sadar': {
    crop: 'onion',
    district: 'Faridpur',
    upazila: 'Faridpur Sadar',
    minimum: '38.24',
    maximum: '42.26',
    currency: 'BDT',
    unit: 'kg',
    methodology:
      'Production cost × (1 + configured margin), with a configured symmetric range. This is guidance, not a validated or mandatory price.',
    production_cost_per_kg: '35.00',
    market_observations: [
      {
        market: 'ফরিদপুর ডেমো বাজার (Faridpur Demo Market)',
        price_per_kg: '44.00',
        source: 'সিমুলেটেড পাইলট উদাহরণ',
        observed_at: MOCK_UPDATED_AT,
        simulated: true,
      },
      {
        market: 'সদর ডেমো হাট (Sadar Demo Market)',
        price_per_kg: '46.00',
        source: 'সিমুলেটেড পাইলট উদাহরণ',
        observed_at: MOCK_UPDATED_AT,
        simulated: true,
      },
    ],
    source_label: 'Simulated development example; not verified market or government data',
    simulated: true,
    updated_at: MOCK_UPDATED_AT,
  },
  Boalmari: {
    crop: 'onion',
    district: 'Faridpur',
    upazila: 'Boalmari',
    minimum: '37.15',
    maximum: '41.05',
    currency: 'BDT',
    unit: 'kg',
    methodology:
      'Production cost × (1 + configured margin), with a configured symmetric range. This is guidance, not a validated or mandatory price.',
    production_cost_per_kg: '34.00',
    market_observations: [
      {
        market: 'বোয়ালমারী পাইলট হাট (Boalmari Demo Market)',
        price_per_kg: '43.00',
        source: 'সিমুলেটেড পাইলট উদাহরণ',
        observed_at: MOCK_UPDATED_AT,
        simulated: true,
      },
    ],
    source_label: 'Simulated upazila fallback; awaiting live ProductionCost seed',
    simulated: true,
    updated_at: MOCK_UPDATED_AT,
  },
  Nagarkanda: {
    crop: 'onion',
    district: 'Faridpur',
    upazila: 'Nagarkanda',
    minimum: '38.78',
    maximum: '42.86',
    currency: 'BDT',
    unit: 'kg',
    methodology:
      'Production cost × (1 + configured margin), with a configured symmetric range. This is guidance, not a validated or mandatory price.',
    production_cost_per_kg: '35.50',
    market_observations: [
      {
        market: 'নগরকান্দা পাইলট হাট (Nagarkanda Demo Market)',
        price_per_kg: '44.50',
        source: 'সিমুলেটেড পাইলট উদাহরণ',
        observed_at: MOCK_UPDATED_AT,
        simulated: true,
      },
    ],
    source_label: 'Simulated upazila fallback; awaiting live ProductionCost seed',
    simulated: true,
    updated_at: MOCK_UPDATED_AT,
  },
}

export const MOCK_PUBLIC_SUMMARY: PublicMarketSummaryResponse = {
  district: 'Faridpur',
  crop: 'onion',
  privacy_threshold: 5,
  suppressed: false,
  groups: [
    {
      upazila: 'Faridpur Sadar',
      transaction_count_band: '10-19',
      average_price_per_kg: 40,
      total_quantity_band: '600-699 kg',
    },
    {
      upazila: 'Boalmari',
      transaction_count_band: '5-9',
      average_price_per_kg: 40,
      total_quantity_band: '300-399 kg',
    },
  ],
  contribution_method:
    'Earliest confirmed sale per farmer and upazila; quantity capped at 1000 kg per farmer',
  source: 'Simulated pilot aggregates (fallback when live threshold not yet met)',
}
