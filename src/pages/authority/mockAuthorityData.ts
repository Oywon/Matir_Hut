import type { AuthorityOverviewModel } from './types'

const DEMO_TIME = '2026-12-09T18:00:00Z'

export const MOCK_AUTHORITY_OVERVIEW: AuthorityOverviewModel = {
  district: 'Faridpur',
  crop: 'onion',
  activeScreeningFlags: 4,
  escalatedCount: 1,
  suppressedGroupsCount: 1,
  calibrationStatus: 'heuristic thresholds; not statistically validated (Simulated)',
  updatedAt: DEMO_TIME,
  isFallback: true,
  briefings: [
    {
      briefingId: 'BRF-FSP-01',
      region: 'Faridpur Sadar',
      alertLevel: 'red',
      indicatorSummary: 'ঘোষিত সময়সীমা অতিক্রান্ত ও দরের ব্যবধান (মডারেটর কর্তৃক উর্ধ্বতন পর্যালোচনায় প্রেরিত)',
      moderatorStatus: 'উর্ধ্বতন পর্যালোচনা',
      updatedAt: DEMO_TIME,
      simulated: true,
    },
    {
      briefingId: 'BRF-NGK-02',
      region: 'Nagarkanda',
      alertLevel: 'orange',
      indicatorSummary: 'ওজন সংক্রান্ত বিরোধ ও আপিল পর্যালোচনাধীন (ব্যক্তিগত নাম গোপন)',
      moderatorStatus: 'আপিল অপেক্ষমাণ',
      updatedAt: DEMO_TIME,
      simulated: true,
    },
    {
      briefingId: 'BRF-BLM-03',
      region: 'Boalmari',
      alertLevel: 'yellow',
      indicatorSummary: '২৪ ঘণ্টায় লেনদেন ঘনত্ব সূচক সক্রিয় — স্বাভাবিক মৌসুমি ব্যস্ততা যাচাই চলছে',
      moderatorStatus: 'নজরদারি',
      updatedAt: DEMO_TIME,
      simulated: true,
    },
  ],
}
