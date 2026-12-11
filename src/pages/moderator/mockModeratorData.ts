import type { ModeratorQueueItem, ModeratorQueueResult } from './types'

const HOURS_AGO = (hours: number) =>
  new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()

export const MODERATOR_REGIONS = [
  'Faridpur Sadar',
  'Boalmari',
  'Nagarkanda',
] as const

export const MOCK_MODERATOR_ITEMS: ModeratorQueueItem[] = [
  {
    queueId: 'sim-case-101',
    caseId: 'sim-case-101',
    transactionId: 'sim-tx-9001',
    title: 'দরের ব্যবধান ও বিলম্বিত ছাড় — পর্যালোচনা প্রয়োজন',
    summary:
      'তালিকাভুক্ত দর প্রচলিত পরিসীমার চেয়ে ভিন্ন এবং ঘোষিত ছাড়ের তারিখ অতিক্রান্ত হয়েছে। পরিবহন বা সংরক্ষণ কারণ যাচাই করা প্রয়োজন।',
    source: 'radar',
    status: 'open',
    alertLevel: 'orange',
    region: 'Faridpur Sadar',
    createdAt: HOURS_AGO(16),
    decision: null,
    decisionReason: null,
    indicators: [
      'price_outlier: নথিভুক্ত দর রেফারেন্সের চেয়ে উল্লেখযোগ্যভাবে ভিন্ন',
      'declared_stock_past_release_date: প্রত্যাশিত ছাড়ের তারিখের পরও মজুত অবশিষ্ট',
    ],
    evidence: [
      {
        id: 'ev-1',
        case_id: 'sim-case-101',
        submitted_by: 'sim-buyer-2',
        evidence_type: 'reference',
        description: 'গুদাম ওজন স্লিপ রেফারেন্স: FSP-2026-104 (Simulated)',
        created_at: HOURS_AGO(12),
      },
    ],
    appeal: null,
    simulated: true,
  },
  {
    queueId: 'sim-flag-102',
    caseId: null,
    transactionId: 'sim-tx-9002',
    title: '২৪ ঘণ্টায় একাধিক সমধর্মী লেনদেন (Radar সংকেত)',
    summary:
      'একই দিনে ৫টির বেশি বিক্রি রেকর্ড নথিভুক্ত হয়েছে। ফসল সংগ্রহের মৌসুমে স্বাভাবিক ব্যস্ততা কি না তা যাচাইয়ের জন্য চিহ্নিত।',
    source: 'radar',
    status: 'open',
    alertLevel: 'yellow',
    region: 'Boalmari',
    createdAt: HOURS_AGO(42),
    decision: null,
    decisionReason: null,
    indicators: [
      'high_transaction_velocity: ২৪ ঘণ্টায় ৫টির বেশি লেনদেন',
    ],
    evidence: [],
    appeal: null,
    simulated: true,
  },
  {
    queueId: 'sim-case-103',
    caseId: 'sim-case-103',
    transactionId: 'sim-tx-9003',
    title: 'পরিমাণ সংক্রান্ত বিরোধ ও চলমান আপিল',
    summary:
      'প্রথম পর্যালোচনায় সিদ্ধান্ত নথিভুক্ত হওয়ার পর ক্রেতা পুনর্বিবেচনার জন্য আপিল জমা দিয়েছেন।',
    source: 'dispute',
    status: 'resolved',
    alertLevel: 'orange',
    region: 'Nagarkanda',
    createdAt: HOURS_AGO(110),
    decision: 'upheld',
    decisionReason: 'প্রাথমিক নথিতে ওজনের পার্থক্য থাকায় উচ্চতর পর্যালোচনা অনুমোদিত।',
    indicators: [
      'dispute: দুই পক্ষের ওজন তথ্যে পার্থক্য',
    ],
    evidence: [
      {
        id: 'ev-2',
        case_id: 'sim-case-103',
        submitted_by: 'sim-farmer-4',
        evidence_type: 'text',
        description: 'স্থানীয় হাটের ডিজিটাল স্কেল রসিদ নম্বর #442 (Simulated)',
        created_at: HOURS_AGO(96),
      },
    ],
    appeal: {
      id: 'app-1',
      case_id: 'sim-case-103',
      appellant_id: 'sim-buyer-3',
      reason: 'পরিবহনের সময় আর্দ্রতা শুকানোর কারণে ওজন কমেছে; নতুন স্লিপ যাচাইয়ের অনুরোধ।',
      status: 'pending',
      decision_reason: null,
      reviewed_by: null,
      reviewed_at: null,
      created_at: HOURS_AGO(28),
    },
    simulated: true,
  },
  {
    queueId: 'sim-case-104',
    caseId: 'sim-case-104',
    transactionId: 'sim-tx-9004',
    title: 'উর্ধ্বতন পর্যালোচনাভুক্ত দীর্ঘমেয়াদি মজুত মামলা',
    summary:
      'তথ্য চাওয়ার পরও প্রত্যাশিত ছাড়ের ব্যাখ্যা না পাওয়ায় মানব মডারেটর এটিকে উর্ধ্বতন পর্যালোচনায় পাঠিয়েছেন।',
    source: 'radar',
    status: 'resolved',
    alertLevel: 'red',
    region: 'Faridpur Sadar',
    createdAt: HOURS_AGO(195),
    decision: 'upheld',
    decisionReason: 'একাধিক নির্দেশক সক্রিয় থাকায় উর্ধ্বতন পর্যালোচনায় পাঠানো হয়েছে।',
    indicators: [
      'declared_stock_past_release_date: ঘোষিত সময়সীমা অতিক্রান্ত',
      'price_outlier: বাজারদরের সাথে উল্লেখযোগ্য ব্যবধান',
    ],
    evidence: [],
    appeal: null,
    simulated: true,
  },
  {
    queueId: 'sim-case-105',
    caseId: 'sim-case-105',
    transactionId: 'sim-tx-9005',
    title: 'গ্রেডিং ভেদে ভিন্ন দরের ব্যাখ্যা গৃহীত',
    summary:
      'উন্নত মানের বীজ-পেঁয়াজ হওয়ায় দামের পার্থক্য ব্যাখ্যাতীত ছিল না; পর্যালোচনা সম্পন্ন হয়েছে।',
    source: 'manual',
    status: 'resolved',
    alertLevel: 'green',
    region: 'Boalmari',
    createdAt: HOURS_AGO(6),
    decision: 'dismissed',
    decisionReason: 'উন্নত গ্রেডের রসিদ যাচাই করে ব্যাখ্যা গ্রহণ করা হয়েছে।',
    indicators: [],
    evidence: [],
    appeal: null,
    simulated: true,
  },
]

export const MOCK_MODERATOR_RESULT: ModeratorQueueResult = {
  items: MOCK_MODERATOR_ITEMS,
  calibrationStatus: 'heuristic thresholds; not statistically validated (Simulated)',
  method:
    'fixed pilot price multipliers, 24-hour transaction velocity and repeated-term counts, and declared stock release dates',
  updatedAt: new Date().toISOString(),
  isFallback: true,
}
