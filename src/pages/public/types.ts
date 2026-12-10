export type MarketObservationItem = {
  market: string
  price_per_kg: string | number
  source: string
  observed_at?: string
  simulated: boolean
}

export type PriceRangeApiResponse = {
  crop: string
  district: string
  upazila: string
  minimum: string
  maximum: string
  currency: string
  unit: string
  methodology: string
  production_cost_per_kg: string
  market_observations: MarketObservationItem[]
  source_label: string
  simulated: boolean
  updated_at: string
}

export type PublicSummaryGroup = {
  upazila: string
  transaction_count_band: string
  average_price_per_kg: number
  total_quantity_band: string
}

export type PublicMarketSummaryResponse = {
  district: string
  crop: string
  privacy_threshold: number
  suppressed: boolean
  groups: PublicSummaryGroup[]
  contribution_method: string
  source: string
}

export type PublicFairRangeResult = {
  data: PriceRangeApiResponse
  isFallback: boolean
  fallbackReason?: string
}

export type PublicMarketSummaryResult = {
  data: PublicMarketSummaryResponse
  isFallback: boolean
  fallbackReason?: string
}

export type PublicTabKey = 'all' | 'prices' | 'stocks' | 'methodology'
