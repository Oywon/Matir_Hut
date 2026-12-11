import { deriveAlertLevel } from './moderatorApi'
import {
  DEFAULT_INNOCENT_EXPLANATIONS,
  MOCK_EVIDENCE_PACKS,
} from './mockEvidencePack'
import type {
  EvidenceFileDownloadResponse,
  EvidencePackageApi,
  EvidencePackViewModel,
} from './evidencePackTypes'

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1'

export const DISALLOWED_ACCUSATORY_TERMS = [
  'guilty',
  'crime',
  'criminal',
  'hoarder',
  'syndicate',
  'fraud',
  'দোষী',
  'অপরাধী',
  'অপরাধ',
  'মজুতদার',
  'প্রতারক',
] as const

export function findAccusatoryTerms(text: string): string[] {
  const lower = text.toLowerCase()
  return DISALLOWED_ACCUSATORY_TERMS.filter((term) => lower.includes(term.toLowerCase()))
}

function authHeaders(): Record<string, string> {
  const token = sessionStorage.getItem('access_token')
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
}

export async function fetchEvidencePackage(caseId: string): Promise<EvidencePackViewModel> {
  const fallback =
    MOCK_EVIDENCE_PACKS[caseId] ?? MOCK_EVIDENCE_PACKS['sim-case-101']
  const token = sessionStorage.getItem('access_token')

  if (!token) {
    return {
      ...fallback,
      isFallback: true,
      fallbackReason:
        'মডারেটর হিসেবে লগইন করা না থাকায় সিমুলেটেড প্রমাণ প্যাক প্রদর্শিত হচ্ছে।',
    }
  }

  try {
    const response = await fetch(
      `${API_BASE}/moderation/cases/${encodeURIComponent(caseId)}/evidence-package`,
      { headers: authHeaders() },
    )
    if (!response.ok) {
      return {
        ...fallback,
        isFallback: true,
        fallbackReason: `লাইভ প্রমাণ প্যাক (${response.status}) পাওয়া না যাওয়ায় সিমুলেটেড প্যাক দেখানো হচ্ছে।`,
      }
    }

    const pkg = (await response.json()) as EvidencePackageApi
    const caseLevel = deriveAlertLevel(pkg.case.decision, pkg.evidence.length ? 2 : 1, pkg.case.source)
    const alertLevel = pkg.case.decision ? caseLevel : (pkg.radar?.level ?? caseLevel)

    return {
      pkg,
      alertLevel,
      indicators: pkg.radar ? pkg.radar.indicators.filter((rule) => rule.fired).map(
        (rule) => `${rule.name}: ${rule.value} (threshold ${rule.threshold})`,
      ) : [
        `মামলার উৎস: ${pkg.case.source} · লেনদেনের অবস্থা: ${pkg.transaction.status}`,
        `লেনদেনের দর: ৳${pkg.transaction.price_per_kg}/কেজি (${pkg.transaction.quantity_kg} কেজি, ${pkg.transaction.upazila})`,
      ],
      sources: [
        ...(pkg.radar?.sources ?? ['ক্রেতা-কৃষক লেনদেন অডিট লগ']),
        `প্রমাণ প্যাক SHA-256: ${pkg.package_sha256.slice(0, 16)}…`,
      ],
      uncertaintyNotes: [
        ...(pkg.radar ? [pkg.radar.uncertainty_note] : []),
        'Radar স্ক্রিনিং হিউরিস্টিক কেবল পর্যালোচনার সংকেত দেয়; এটি স্বয়ংক্রিয় সিদ্ধান্ত নয়।',
        'AI সহায়ক খসড়া প্রান্তিক ব্যাকএন্ড endpoint যুক্ত না হওয়া পর্যন্ত স্থানীয় খসড়া টেমপ্লেট ব্যবহৃত হচ্ছে।',
      ],
      dataGaps: pkg.evidence.length
        ? ['সংযুক্ত প্রমাণের প্রাসঙ্গিকতা মানব মডারেটর দ্বারা যাচাই সাপেক্ষ।']
        : ['এখনো কোনো প্রমাণ বা নথি জমা হয়নি।'],
      innocentExplanations: DEFAULT_INNOCENT_EXPLANATIONS.map((label, index) => ({
        id: `chk-${index + 1}`,
        label,
        checked: false,
      })),
      aiDraft: `পর্যালোচনা সারসংক্ষেপ (খসড়া): ${pkg.transaction.upazila}, ${pkg.transaction.district} এলাকার ${pkg.transaction.quantity_kg} কেজি পেঁয়াজ লেনদেন (৳${pkg.transaction.price_per_kg}/কেজি) সম্পর্কে "${pkg.case.title}" মামলাটি পর্যালোচনাধীন। স্বাভাবিক ব্যাখ্যা ও জমাকৃত প্রমাণ যাচাই করে মানব মডারেটর সিদ্ধান্ত নেবেন।`,
      aiDraftSimulated: true,
      isFallback: false,
    }
  } catch {
    return {
      ...fallback,
      isFallback: true,
      fallbackReason:
        'লাইভ সার্ভারের সাথে সংযোগ না হওয়ায় সিমুলেটেড প্রমাণ প্যাক দেখানো হচ্ছে।',
    }
  }
}

export async function fetchEvidenceFileDownload(
  fileId: string,
): Promise<EvidenceFileDownloadResponse> {
  const response = await fetch(
    `${API_BASE}/moderation/evidence-files/${encodeURIComponent(fileId)}/download`,
    { headers: authHeaders() },
  )
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(
      typeof body?.detail === 'string'
        ? body.detail
        : `ডাউনলোড লিংক পাওয়া যায়নি (${response.status})`,
    )
  }
  return (await response.json()) as EvidenceFileDownloadResponse
}

export function buildApprovedExportJson(
  viewModel: EvidencePackViewModel,
  approvedDraft: string,
  checkedExplanations: string[],
  approvalNote: string,
): string {
  return JSON.stringify(
    {
      approved_by_human_moderator: true,
      approved_at: new Date().toISOString(),
      case_id: viewModel.pkg.case.id,
      package_sha256: viewModel.pkg.package_sha256,
      case_chain_valid: viewModel.pkg.audit.case_chain_valid,
      transaction_chain_valid: viewModel.pkg.audit.transaction_chain_valid,
      checked_innocent_explanations: checkedExplanations,
      approved_summary: approvedDraft.trim(),
      moderator_approval_note: approvalNote.trim(),
      simulated: Boolean(viewModel.pkg.case.simulated || viewModel.isFallback || viewModel.aiDraftSimulated),
    },
    null,
    2,
  )
}
