import type {
  AlertTimelinePoint,
  ChartProvenance,
  FairPricePoint,
  LotAgeBucket,
  PriceSpreadPoint,
  ReleaseComparisonPoint,
} from './types'

const DEMO_UPDATED_AT = '2026-12-09T18:00:00Z'

export const MOCK_FAIR_PRICE_SERIES: FairPricePoint[] = [
  { date: '2026-12-03', fairMin: 37.8, fairMax: 41.8, fairMid: 39.8, farmerPrice: 38.5 },
  { date: '2026-12-04', fairMin: 38.0, fairMax: 42.0, fairMid: 40.0, farmerPrice: 39.0 },
  { date: '2026-12-05', fairMin: 38.24, fairMax: 42.26, fairMid: 40.25, farmerPrice: 37.4 },
  { date: '2026-12-06', fairMin: 38.24, fairMax: 42.26, fairMid: 40.25, farmerPrice: 40.5 },
  { date: '2026-12-07', fairMin: 38.5, fairMax: 42.5, fairMid: 40.5, farmerPrice: 41.2 },
  { date: '2026-12-08', fairMin: 38.5, fairMax: 42.5, fairMid: 40.5, farmerPrice: 39.8 },
  { date: '2026-12-09', fairMin: 38.24, fairMax: 42.26, fairMid: 40.25, farmerPrice: 41.0 },
]

export const MOCK_FAIR_PRICE_PROVENANCE: ChartProvenance = {
  sourceLabel: 'ফরিদপুর সদর পাইলট ইনপুট + সিমুলেটেড বাজারদর (Simulated)',
  updatedAt: DEMO_UPDATED_AT,
  simulated: true,
  calculationSteps: [
    'ভিত্তি মূল্য = নিবন্ধিত উৎপাদন ব্যয় (৳৩৫.০০/কেজি) × (১ + অনুমোদিত মার্জিন ১৫%) = ৳৪০.২৫/কেজি।',
    'ন্যায্য দামের পরিসীমা = ভিত্তি মূল্য ± ৫% (৳৩৮.২৪ – ৳৪২.২৬/কেজি)।',
    'কৃষকের বিক্রি বিন্দুগুলো নিশ্চিত ও অপেক্ষমাণ লেনদেনের অনুমিত পাইলট রেকর্ড থেকে নেওয়া হয়েছে।',
  ],
  uncertaintyNote:
    'এটি নির্দেশনামূলক হিসাব; সরকারি নির্ধারিত মূল্য বা যাচাইকৃত পূর্বাভাস নয়।',
}

export const MOCK_PRICE_SPREAD_SERIES: PriceSpreadPoint[] = [
  { date: '2026-12-03', farmGate: 38.5, wholesale: 44.0, retail: 52.0 },
  { date: '2026-12-04', farmGate: 39.0, wholesale: 45.0, retail: 53.5 },
  { date: '2026-12-05', farmGate: 37.4, wholesale: 45.5, retail: 55.0 },
  { date: '2026-12-06', farmGate: 40.5, wholesale: 46.0, retail: 55.5 },
  { date: '2026-12-07', farmGate: 41.2, wholesale: 46.5, retail: 56.0 },
  { date: '2026-12-08', farmGate: 39.8, wholesale: 45.8, retail: 54.5 },
  { date: '2026-12-09', farmGate: 41.0, wholesale: 46.0, retail: 54.0 },
]

export const MOCK_PRICE_SPREAD_PROVENANCE: ChartProvenance = {
  sourceLabel: 'ফরিদপুর পাইলট বাজার পর্যবেক্ষণ (Simulated)',
  updatedAt: DEMO_UPDATED_AT,
  simulated: true,
  calculationSteps: [
    'প্রতিদিন ফরিদপুর সদর এলাকার খামার পর্যায়, পাইকারি এবং খুচরা পর্যায়ের গড় দর তুলনা করা হয়েছে।',
    'খামার-থেকে-খুচরা ব্যবধান = খুচরা দাম − খামার পর্যায়ের দাম।',
  ],
  uncertaintyNote:
    'উপাদানগত পরিবহন ও আড়ত খরচ যোগ হলে স্বাভাবিক ব্যবধান এলাকাভেদে বদলাতে পারে।',
}

export const MOCK_ALERT_TIMELINE: AlertTimelinePoint[] = [
  { date: '2026-12-03', green: 14, yellow: 2, orange: 0, red: 0 },
  { date: '2026-12-04', green: 16, yellow: 3, orange: 1, red: 0 },
  { date: '2026-12-05', green: 12, yellow: 4, orange: 2, red: 1 },
  { date: '2026-12-06', green: 15, yellow: 2, orange: 1, red: 0 },
  { date: '2026-12-07', green: 18, yellow: 1, orange: 1, red: 0 },
  { date: '2026-12-08', green: 17, yellow: 2, orange: 0, red: 0 },
  { date: '2026-12-09', green: 19, yellow: 2, orange: 1, red: 0 },
]

export const MOCK_ALERT_TIMELINE_PROVENANCE: ChartProvenance = {
  sourceLabel: 'Radar স্ক্রিনিং ও মডারেটর কিউ (Simulated)',
  updatedAt: DEMO_UPDATED_AT,
  simulated: true,
  calculationSteps: [
    '০টি নির্দেশক সক্রিয় = স্বাভাবিক (সবুজ), ১টি = নজরদারি (হলুদ), ২ বা ততোধিক = অস্বাভাবিক ধারা (কমলা)।',
    'লাল স্তর কেবল মানব মডারেটর "উর্ধ্বতন পর্যালোচনা" সিদ্ধান্ত নিলে যুক্ত হয়।',
    'প্রতিটি সংকেত কেবল পর্যালোচনার আহ্বান—এটি কোনো অভিযোগ বা দোষী সাব্যস্তকরণ নয়।',
  ],
  uncertaintyNote:
    'বর্তমান Radar থ্রেশহোল্ডগুলো পাইলট হিউরিস্টিক; পরিসংখ্যানগতভাবে ক্যালিব্রেট করা নয়।',
}

export const MOCK_LOT_AGE_BUCKETS: LotAgeBucket[] = [
  { ageBand: '০–৭ দিন', lotCount: 18, quantityKg: 4250 },
  { ageBand: '৮–১৪ দিন', lotCount: 11, quantityKg: 3100 },
  { ageBand: '১৫–৩০ দিন', lotCount: 7, quantityKg: 1850 },
  { ageBand: '৩১+ দিন', lotCount: 3, quantityKg: 620, suppressed: true },
]

export const MOCK_LOT_AGE_PROVENANCE: ChartProvenance = {
  sourceLabel: 'সমষ্টিগত লট বয়স সূচক · ফরিদপুর (Simulated)',
  updatedAt: DEMO_UPDATED_AT,
  simulated: true,
  calculationSteps: [
    'ক্রেতা কর্তৃক নিশ্চিত প্রতিটি লটের বয়স = বর্তমান তারিখ − লট তৈরির তারিখ।',
    'জনসমক্ষে কেবল বয়সভিত্তিক সমষ্টিগত সংখ্যা ও পরিমাণ দেখানো হয়; কোনো কৃষক বা ক্রেতার নাম প্রকাশ করা হয় না।',
    '"স্বাভাবিক সংরক্ষণ সময়" বর্তমানে কনফিগ প্লেসহোল্ডার (BARI/DAE অনুমোদন সাপেক্ষ)।',
  ],
  uncertaintyNote:
    '৫টির কম স্বতন্ত্র অংশগ্রহণকারী থাকলে গোপনীয়তার স্বার্থে ৩১+ দিন বা অনুরূপ শ্রেণি সীমিত/সাপ্রেসড হিসেবে দেখানো হয়।',
}

export const MOCK_RELEASE_COMPARISON: ReleaseComparisonPoint[] = [
  { period: 'সপ্তাহ ১', declaredKg: 2400, actualKg: 2300 },
  { period: 'সপ্তাহ ২', declaredKg: 2800, actualKg: 2650 },
  { period: 'সপ্তাহ ৩', declaredKg: 3200, actualKg: 2150 },
  { period: 'সপ্তাহ ৪', declaredKg: 2600, actualKg: 2540 },
]

export const MOCK_RELEASE_PROVENANCE: ChartProvenance = {
  sourceLabel: 'ঘোষিত মজুত ও ছাড়ের রেকর্ড (Simulated)',
  updatedAt: DEMO_UPDATED_AT,
  simulated: true,
  calculationSteps: [
    'ঘোষিত ছাড় = ক্রেতার স্টক ঘোষণায় উল্লিখিত প্রত্যাশিত ছাড়ের তারিখের মোট পরিমাণ (কেজি)।',
    'প্রকৃত ছাড় = সংশ্লিষ্ট সময়ে নথিভুক্ত স্টক ছাড় (release movement) লেনদেনের যোগফল (কেজি)।',
    'পার্থক্য দেখা গেলে কোল্ড স্টোরেজ সময়সূচি বা পরিবহনের কারণেও তা হতে পারে; মানব পর্যালোচনা প্রয়োজন।',
  ],
  uncertaintyNote:
    'ক্ষতি বা নষ্ট (loss) মুভমেন্ট আলাদাভাবে নথিভুক্ত হয় এবং ছাড়ের হিসাবে অন্তর্ভুক্ত নয়।',
}
