import { MOCK_AUTHORITY_OVERVIEW } from './mockAuthorityData'
import type { AuthorityOverviewModel } from './types'

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1'

export async function fetchAuthorityOverview(): Promise<AuthorityOverviewModel> {
  const token = sessionStorage.getItem('access_token')
  if (!token) {
    return {
      ...MOCK_AUTHORITY_OVERVIEW,
      fallbackReason:
        'অথরিটি হিসেবে লগইন করা না থাকায় সিমুলেটেড সমষ্টিগত প্রতিবেদন প্রদর্শিত হচ্ছে।',
    }
  }

  try {
    const [radarRes, summaryRes] = await Promise.all([
      fetch(`${API_BASE}/moderation/radar`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${API_BASE}/public/market-summary?district=Faridpur&crop=onion`),
    ])

    if (!radarRes.ok || !summaryRes.ok) {
      return {
        ...MOCK_AUTHORITY_OVERVIEW,
        fallbackReason: `লাইভ অথরিটি সূচক (${radarRes.status}/${summaryRes.status}) পাওয়া না যাওয়ায় সিমুলেটেড প্রতিবেদন দেখানো হচ্ছে।`,
      }
    }

    const radar = (await radarRes.json()) as {
      calibration_status: string
      flags: Array<{ type: string; explanation: string; count?: number; simulated?: boolean }>
    }
    const summary = (await summaryRes.json()) as {
      suppressed: boolean
      groups: Array<{ upazila: string }>
    }

    const liveFlags = radar.flags.filter((flag) => !flag.simulated)
    const briefings = liveFlags.slice(0, 6).map((flag, idx) => ({
      briefingId: `RADAR-${idx + 1}`,
      region: 'Faridpur (সমষ্টিগত)',
      alertLevel: 'yellow' as const,
      indicatorSummary: `${flag.type}: ${flag.explanation}`,
      moderatorStatus: 'মানব পর্যালোচনার জন্য চিহ্নিত',
      updatedAt: new Date().toISOString(),
      simulated: false,
    }))

    return {
      district: 'Faridpur',
      crop: 'onion',
      activeScreeningFlags: liveFlags.reduce((total, flag) => total + (flag.count ?? 1), 0),
      escalatedCount: 0,
      suppressedGroupsCount: summary.suppressed ? 1 : 0,
      calibrationStatus: radar.calibration_status,
      briefings,
      updatedAt: new Date().toISOString(),
      isFallback: false,
    }
  } catch {
    return {
      ...MOCK_AUTHORITY_OVERVIEW,
      fallbackReason:
        'লাইভ সার্ভারের সাথে সংযোগ না হওয়ায় সিমুলেটেড অথরিটি প্রতিবেদন দেখানো হচ্ছে।',
    }
  }
}
