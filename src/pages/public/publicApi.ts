import {
  MOCK_FAIR_PRICE_PROVENANCE,
  MOCK_FAIR_PRICE_SERIES,
  type ChartProvenance,
  type FairPricePoint,
} from '../../charts'
import {
  MOCK_FAIR_RANGE_BY_UPAZILA,
  MOCK_PUBLIC_SUMMARY,
} from './mockPublicData'
import type {
  PriceRangeApiResponse,
  PublicFairRangeResult,
  PublicMarketSummaryResponse,
  PublicMarketSummaryResult,
} from './types'

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1'

export async function fetchPublicFairRange(
  upazila: string,
  district = 'Faridpur',
  crop = 'onion',
): Promise<PublicFairRangeResult> {
  const fallback =
    MOCK_FAIR_RANGE_BY_UPAZILA[upazila] ?? MOCK_FAIR_RANGE_BY_UPAZILA['Faridpur Sadar']

  try {
    const query = new URLSearchParams({ district, upazila, crop }).toString()
    const response = await fetch(`${API_BASE}/prices/fair-range?${query}`)
    if (!response.ok) {
      return {
        data: fallback,
        isFallback: true,
        fallbackReason: `লাইভ API (${response.status}) পাওয়া না যাওয়ায় সিমুলেটেড তথ্য দেখানো হচ্ছে।`,
      }
    }
    const data = (await response.json()) as PriceRangeApiResponse
    return { data, isFallback: false }
  } catch {
    return {
      data: fallback,
      isFallback: true,
      fallbackReason: 'লাইভ সার্ভারের সাথে সংযোগ না হওয়ায় সিমুলেটেড তথ্য দেখানো হচ্ছে।',
    }
  }
}

export async function fetchPublicMarketSummary(
  district = 'Faridpur',
  crop = 'onion',
): Promise<PublicMarketSummaryResult> {
  try {
    const query = new URLSearchParams({ district, crop }).toString()
    const response = await fetch(`${API_BASE}/public/market-summary?${query}`)
    if (!response.ok) {
      return {
        data: MOCK_PUBLIC_SUMMARY,
        isFallback: true,
        fallbackReason: `লাইভ সারসংক্ষেপ (${response.status}) পাওয়া না যাওয়ায় সিমুলেটেড সারসংক্ষেপ দেখানো হচ্ছে।`,
      }
    }
    const data = (await response.json()) as PublicMarketSummaryResponse
    return { data, isFallback: false }
  } catch {
    return {
      data: MOCK_PUBLIC_SUMMARY,
      isFallback: true,
      fallbackReason: 'লাইভ সারসংক্ষেপ লোড না হওয়ায় সিমুলেটেড সারসংক্ষেপ দেখানো হচ্ছে।',
    }
  }
}

export function buildFairPriceSeriesWithToday(
  fairRange: PriceRangeApiResponse,
): { series: FairPricePoint[]; provenance: ChartProvenance } {
  const min = Number(fairRange.minimum)
  const max = Number(fairRange.maximum)
  const mid = Number(((min + max) / 2).toFixed(2))
  const todayIso = fairRange.updated_at.slice(0, 10) || new Date().toISOString().slice(0, 10)

  const historical = MOCK_FAIR_PRICE_SERIES.slice(0, -1)
  const series: FairPricePoint[] = [
    ...historical,
    {
      date: todayIso,
      fairMin: min,
      fairMax: max,
      fairMid: mid,
      farmerPrice: fairRange.market_observations.length
        ? Number(fairRange.market_observations[0].price_per_kg)
        : null,
    },
  ]

  return {
    series,
    provenance: {
      ...MOCK_FAIR_PRICE_PROVENANCE,
      sourceLabel: `${fairRange.source_label} · পূর্ববর্তী দিনসমূহ সিমুলেটেড`,
      updatedAt: fairRange.updated_at,
      simulated: true,
    },
  }
}
