import type { EvidencePackViewModel } from './evidencePackTypes'

const ISO_RECENT = '2026-12-09T14:30:00Z'
const ISO_EARLIER = '2026-12-08T09:15:00Z'

export const MOCK_EVIDENCE_CASE_OPTIONS = [
  { id: 'sim-case-101', label: 'মামলা #101 · দরের ব্যবধান ও বিলম্বিত ছাড় (ফরিদপুর সদর)' },
  { id: 'sim-case-103', label: 'মামলা #103 · পরিমাণ সংক্রান্ত বিরোধ ও আপিল (নগরকান্দা)' },
  { id: 'sim-case-104', label: 'মামলা #104 · উর্ধ্বতন পর্যালোচনাভুক্ত মজুত (ফরিদপুর সদর)' },
] as const

export const DEFAULT_INNOCENT_EXPLANATIONS = [
  'ফসলের গ্রেড, আর্দ্রতা বা বীজ-পেঁয়াজের মানের কারণে দরের পার্থক্য হতে পারে কি না তা যাচাই করা।',
  'কোল্ড স্টোরেজ বা গুদাম সংরক্ষণের স্বাভাবিক সময়সূচি ও পরিবহন বিলম্ব আছে কি না তা দেখা।',
  'একই দিনে একাধিক আড়ত বা খরিদ্দারের সাথে খণ্ড খণ্ড লেনদেন হয়েছে কি না তা মিলিয়ে দেখা।',
  'স্থানীয় হাটের তাৎক্ষণিক সরবরাহ বা পরিবহন ব্যয়ের পরিবর্তন যাচাই করা।',
] as const

export const MOCK_EVIDENCE_PACKS: Record<string, EvidencePackViewModel> = {
  'sim-case-101': {
    pkg: {
      package_version: 1,
      case: {
        id: 'sim-case-101',
        transaction_id: 'sim-tx-9001',
        title: 'দরের ব্যবধান ও বিলম্বিত ছাড় — পর্যালোচনা প্রয়োজন',
        summary:
          'নথিভুক্ত দর স্থানীয় ন্যায্য পরিসীমার চেয়ে ভিন্ন এবং ঘোষিত ছাড়ের তারিখ অতিক্রান্ত হওয়ায় মানব পর্যালোচনার জন্য প্রস্তুত প্রমাণ প্যাক।',
        source: 'radar',
        status: 'open',
        decision: null,
        decision_reason: null,
        reviewed_by: null,
        reviewed_at: null,
        created_at: ISO_RECENT,
        evidence: [
          {
            id: 'ev-1',
            case_id: 'sim-case-101',
            submitted_by: 'sim-buyer-2',
            evidence_type: 'reference',
            description: 'গুদাম ওজন স্লিপ রেফারেন্স: FSP-2026-104 (Simulated)',
            created_at: ISO_RECENT,
          },
        ],
        appeal: null,
      },
      transaction: {
        id: 'sim-tx-9001',
        farmer_id: 'sim-farmer-1',
        buyer_id: 'sim-buyer-2',
        crop: 'onion',
        quantity_kg: '850.000',
        price_per_kg: '37.40',
        district: 'Faridpur',
        upazila: 'Faridpur Sadar',
        sale_date: ISO_EARLIER,
        status: 'confirmed',
        created_at: ISO_EARLIER,
      },
      evidence: [
        {
          id: 'ev-1',
          case_id: 'sim-case-101',
          submitted_by: 'sim-buyer-2',
          evidence_type: 'reference',
          description: 'গুদাম ওজন স্লিপ রেফারেন্স: FSP-2026-104 (Simulated)',
          created_at: ISO_RECENT,
        },
      ],
      evidence_files: [
        {
          id: 'file-101',
          evidence_id: 'ev-1',
          original_filename: 'warehouse-slip-fsp-104.pdf',
          content_type: 'application/pdf',
          size_bytes: 184320,
          sha256: '4a7f2c9d1b8e30f4c2a1d9e0b5c7a8d3e4f1b2c3d4e5f6a7b8c9d0e1f2a3b4c5',
          created_at: ISO_RECENT,
        },
      ],
      appeal: null,
      audit: {
        case_chain_valid: true,
        transaction_chain_valid: true,
        case_events: [
          {
            id: 'ce-1',
            actor_id: 'sim-mod-1',
            event_type: 'case_opened',
            occurred_at: ISO_RECENT,
            payload: { source: 'radar', transaction_id: 'sim-tx-9001' },
            payload_valid_json: true,
            previous_hash: '',
            event_hash: '8c12f3a90e7b1124a56e98d21b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c',
          },
        ],
        transaction_events: [
          {
            id: 'te-1',
            actor_id: 'sim-farmer-1',
            event_type: 'transaction_created',
            occurred_at: ISO_EARLIER,
            payload: { quantity_kg: '850.000', price_per_kg: '37.40' },
            payload_valid_json: true,
            previous_hash: '',
            event_hash: '1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c',
          },
          {
            id: 'te-2',
            actor_id: 'sim-buyer-2',
            event_type: 'transaction_confirmed',
            occurred_at: ISO_RECENT,
            payload: { confirm: true },
            payload_valid_json: true,
            previous_hash: '1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c',
            event_hash: '9f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4c3b2a1f0e9d8c7b6a5f4e3d2c1b0a9f8e',
          },
        ],
      },
      package_sha256: '7e5a9d3b1c4f6a8e2d0b4c6f8a1e3d5b7c9a0f2e4d6b8a1c3e5f7a9b0d2c4e6f',
    },
    alertLevel: 'orange',
    indicators: [
      'price_outlier: লেনদেনের দর (৳৩৭.৪০/কেজি) নির্ধারিত ন্যায্য পরিসীমার (৳৩৮.২৪ – ৳৪২.২৬) নিচে।',
      'declared_stock_past_release_date: ঘোষিত ছাড়ের তারিখ পার হওয়ার পরও অবশিষ্ট মজুত রয়েছে।',
    ],
    sources: [
      'ফরিদপুর সদর পাইলট উৎপাদন ব্যয় ও মার্জিন ইনপুট (Simulated)',
      'ক্রেতা-নিশ্চিত লেনদেন ও মজুত অডিট লগ',
    ],
    uncertaintyNotes: [
      'Radar থ্রেশহোল্ডগুলো পাইলট হিউরিস্টিক; পরিসংখ্যানগতভাবে ক্যালিব্রেট করা নয়।',
      'স্বাভাবিক সংরক্ষণ সময়সূচি এখনো BARI/DAE থেকে নিশ্চিত হওয়া প্লেসহোল্ডার।',
    ],
    dataGaps: [
      'এই লটের পেঁয়াজের আর্দ্রতা ও গ্রেড-সম্পর্কিত পৃথক মান সনদ এখনো জমা হয়নি।',
      'আড়ত থেকে খুচরা পর্যায়ের তাৎক্ষণিক পরিবহন খরচ এই রেকর্ডে অনুপস্থিত।',
    ],
    innocentExplanations: DEFAULT_INNOCENT_EXPLANATIONS.map((label, index) => ({
      id: `chk-${index + 1}`,
      label,
      checked: index === 0,
    })),
    aiDraft:
      'পর্যালোচনা সারসংক্ষেপ (খসড়া): ফরিদপুর সদরের ৮৫০ কেজি পেঁয়াজের লেনদেনটি (৳৩৭.৪০/কেজি) প্রচলিত ন্যায্য পরিসীমার কিছুটা নিচে হওয়ায় এবং ঘোষিত ছাড়ের তারিখ অতিক্রম করায় পর্যালোচনার জন্য চিহ্নিত হয়েছে। এটি কেবল একটি অস্বাভাবিক ধারা—পরিশেষে সিদ্ধান্ত নেওয়ার আগে পেঁয়াজের গ্রেড, আর্দ্রতা ও সংরক্ষণের ব্যাখ্যা যাচাই করা প্রয়োজন।',
    aiDraftSimulated: true,
    isFallback: true,
  },
}

MOCK_EVIDENCE_PACKS['sim-case-103'] = {
  ...MOCK_EVIDENCE_PACKS['sim-case-101'],
  pkg: {
    ...MOCK_EVIDENCE_PACKS['sim-case-101'].pkg,
    case: {
      ...MOCK_EVIDENCE_PACKS['sim-case-101'].pkg.case,
      id: 'sim-case-103',
      transaction_id: 'sim-tx-9003',
      title: 'পরিমাণ সংক্রান্ত বিরোধ ও চলমান আপিল',
      source: 'dispute',
      status: 'resolved',
      decision: 'upheld',
      decision_reason: 'ওজন রসিদের পার্থক্য থাকায় উচ্চতর পর্যালোচনা অনুমোদিত।',
      appeal: {
        id: 'app-1',
        case_id: 'sim-case-103',
        appellant_id: 'sim-buyer-3',
        reason: 'পরিবহনে আর্দ্রতা শুকানোর কারণে ওজন কমেছে; নতুন স্লিপ যাচাইয়ের অনুরোধ।',
        status: 'pending',
        decision_reason: null,
        reviewed_by: null,
        reviewed_at: null,
        created_at: ISO_RECENT,
      },
    },
    transaction: {
      ...MOCK_EVIDENCE_PACKS['sim-case-101'].pkg.transaction,
      id: 'sim-tx-9003',
      upazila: 'Nagarkanda',
      price_per_kg: '40.00',
      quantity_kg: '520.000',
      status: 'disputed',
    },
  },
  alertLevel: 'orange',
  aiDraft:
    'পর্যালোচনা সারসংক্ষেপ (খসড়া): নগরকান্দার ৫২০ কেজি লেনদেনে ওজন সংক্রান্ত বিরোধ ও একটি অপেক্ষমাণ আপিল রয়েছে। আপিলে পরিবহনকালীন শুকানোর বিষয়টি উল্লেখ করা হয়েছে; নতুন ওজন স্লিপ যাচাই করে নিরপেক্ষ সিদ্ধান্ত নেওয়া উচিত।',
}

MOCK_EVIDENCE_PACKS['sim-case-104'] = {
  ...MOCK_EVIDENCE_PACKS['sim-case-101'],
  pkg: {
    ...MOCK_EVIDENCE_PACKS['sim-case-101'].pkg,
    case: {
      ...MOCK_EVIDENCE_PACKS['sim-case-101'].pkg.case,
      id: 'sim-case-104',
      transaction_id: 'sim-tx-9004',
      title: 'উর্ধ্বতন পর্যালোচনাভুক্ত দীর্ঘমেয়াদি মজুত মামলা',
      status: 'resolved',
      decision: 'upheld',
      decision_reason: 'একাধিক নির্দেশক সক্রিয় থাকায় উর্ধ্বতন পর্যালোচনায় পাঠানো হয়েছে।',
    },
  },
  alertLevel: 'red',
  aiDraft:
    'পর্যালোচনা সারসংক্ষেপ (খসড়া): একাধিক নির্দেশক ও সময়সীমা অতিক্রমের কারণে মানব মডারেটর মামলাটি উর্ধ্বতন পর্যালোচনায় পাঠিয়েছেন। অতিরিক্ত প্রমাণ পাওয়া গেলে পুনর্মূল্যায়ন করা যাবে।',
}
