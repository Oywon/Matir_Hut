import { useState } from 'react'
import { CheckCircle2, Copy, Lock, Printer, ShieldCheck } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  NoticeBanner,
  SimulatedBadge,
  TextareaField,
} from '../../components'
import { buildApprovedExportJson, findAccusatoryTerms } from './evidencePackApi'
import type { EvidencePackViewModel, InnocentExplanationItem } from './evidencePackTypes'
import { submitCaseDecision } from './moderatorApi'
import type { ModeratorActionKey } from './types'

type EvidencePackDraftEditorProps = {
  viewModel: EvidencePackViewModel
}

export function EvidencePackDraftEditor({ viewModel }: EvidencePackDraftEditorProps) {
  const [checks, setChecks] = useState<InnocentExplanationItem[]>(viewModel.innocentExplanations)
  const [draft, setDraft] = useState(viewModel.aiDraft)
  const [approvalNote, setApprovalNote] = useState('')
  const [selectedAction, setSelectedAction] = useState<ModeratorActionKey>('watch')
  const [approvedJson, setApprovedJson] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'error'
    text: string
  } | null>(null)

  const blockedTerms = findAccusatoryTerms(draft)
  const noteBlockedTerms = findAccusatoryTerms(approvalNote)
  const allBlockedTerms = Array.from(new Set([...blockedTerms, ...noteBlockedTerms]))
  const checkedLabels = checks.filter((item) => item.checked).map((item) => item.label)
  const canApprove =
    checkedLabels.length > 0 &&
    allBlockedTerms.length === 0 &&
    draft.trim().length >= 20 &&
    approvalNote.trim().length >= 10

  function toggleCheck(id: string) {
    setChecks((prev) =>
      prev.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item)),
    )
    setApprovedJson(null)
  }

  async function handleApprove() {
    if (!canApprove) {
      setFeedback({
        tone: 'error',
        text: 'অনুমোদনের আগে অন্তত ১টি স্বাভাবিক কারণ যাচাই করুন, নিরপেক্ষ ভাষা নিশ্চিত করুন এবং কমপক্ষে ১০ অক্ষরের নোট লিখুন।',
      })
      return
    }

    setBusy(true)
    try {
      const canRecordLive =
        !viewModel.isFallback &&
        (viewModel.pkg.case.status === 'open' || viewModel.pkg.case.status === 'reviewing')

      if (canRecordLive) {
        await submitCaseDecision(viewModel.pkg.case.id, selectedAction, approvalNote)
      }

      const exported = buildApprovedExportJson(
        viewModel,
        draft,
        checkedLabels,
        approvalNote,
      )
      setApprovedJson(exported)
      setFeedback({
        tone: 'success',
        text: canRecordLive
          ? 'প্রমাণ প্যাক মানব মডারেটর দ্বারা অনুমোদিত এবং সার্ভারে নথিভুক্ত হয়েছে।'
          : 'প্রমাণ প্যাক মানব মডারেটর দ্বারা অনুমোদিত হয়েছে (সিমুলেটেড / রিভিউ মোড)।',
      })
    } catch (error) {
      setFeedback({
        tone: 'error',
        text: error instanceof Error ? error.message : 'অনুমোদন সংরক্ষণ করা যায়নি।',
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleCopyExport() {
    if (!approvedJson) return
    try {
      await navigator.clipboard.writeText(approvedJson)
      setFeedback({ tone: 'success', text: 'অনুমোদিত প্রমাণ প্যাক ক্লিপবোর্ডে কপি করা হয়েছে।' })
    } catch {
      setFeedback({ tone: 'warning', text: 'ক্লিপবোর্ডে কপি করা যায়নি; নিচের বক্স থেকে কপি করুন।' })
    }
  }

  return (
    <Card>
      <CardHeader
        title="স্বাভাবিক কারণ যাচাই, AI খসড়া সম্পাদনা ও মানব অনুমোদন"
        subtitle="নিয়ম: মানব মডারেটরের অনুমোদন ছাড়া কোনো খসড়া বা প্রতিবেদন সিস্টেমের বাইরে যাবে না।"
        action={
          approvedJson ? (
            <Badge tone="green">অনুমোদিত</Badge>
          ) : (
            <Badge tone="orange">অনুমোদন অপেক্ষমাণ</Badge>
          )
        }
      />

      <div className="sh-mod-meta-row" style={{ marginBottom: 12 }}>
        {viewModel.aiDraftSimulated && <SimulatedBadge variant="pill" />}
        <span>
          AI কেবল তথ্য সাজিয়ে খসড়া দেয় — কোনো সংখ্যা হিসাব বা চূড়ান্ত রায় দেয় না।
        </span>
      </div>

      <div className="sh-mod-section" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
        <strong>১. সম্ভাব্য স্বাভাবিক কারণসমূহ যাচাই (Innocent explanations to check)</strong>
        <div className="sh-evp-checklist">
          {checks.map((item) => (
            <label className="sh-evp-check-item" key={item.id}>
              <input
                type="checkbox"
                checked={item.checked}
                onChange={() => toggleCheck(item.id)}
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="sh-mod-section">
        <TextareaField
          label="২. সম্পাদনাযোগ্য সারসংক্ষেপ খসড়া (নিরপেক্ষ ভাষা আবশ্যক)"
          value={draft}
          error={
            blockedTerms.length
              ? `অভিযোগমূলক শব্দ গ্রহণযোগ্য নয়: ${blockedTerms.join(', ')}`
              : undefined
          }
          hint="দোষারোপ নয়, কেবল তথ্যগত পর্যবেক্ষণ ও যাচাইয়ের বিষয় লিখুন।"
          onChange={(e) => {
            setDraft(e.target.value)
            setApprovedJson(null)
          }}
        />
      </div>

      <div className="sh-mod-section">
        <div className="sh-evp-approval-box">
          <div className="sh-mod-item-top">
            <span className="sh-chart-legend-item">
              {approvedJson ? (
                <CheckCircle2 size={16} aria-hidden="true" />
              ) : (
                <Lock size={16} aria-hidden="true" />
              )}
              <strong>৩. মডারেটর অনুমোদন গেট (Mandatory Approval)</strong>
            </span>
          </div>

          <div className="sh-mod-actions sh-no-print" role="group" aria-label="প্রস্তাবিত সিদ্ধান্ত">
            <Button
              size="sm"
              variant={selectedAction === 'explained' ? 'primary' : 'outline'}
              aria-pressed={selectedAction === 'explained'}
              onClick={() => setSelectedAction('explained')}
            >
              ব্যাখ্যা গৃহীত
            </Button>
            <Button
              size="sm"
              variant={selectedAction === 'watch' ? 'primary' : 'outline'}
              aria-pressed={selectedAction === 'watch'}
              onClick={() => setSelectedAction('watch')}
            >
              নজরদারি / আরও তথ্য
            </Button>
            <Button
              size="sm"
              variant={selectedAction === 'escalate' ? 'danger' : 'outline'}
              aria-pressed={selectedAction === 'escalate'}
              onClick={() => setSelectedAction('escalate')}
            >
              উর্ধ্বতন পর্যালোচনা
            </Button>
          </div>

          <TextareaField
            label="অনুমোদনের নোট (আবশ্যক, কমপক্ষে ১০ অক্ষর)"
            placeholder="যাচাইকৃত স্বাভাবিক কারণ ও সিদ্ধান্তের যুক্তি লিখুন…"
            value={approvalNote}
            error={
              noteBlockedTerms.length
                ? `অভিযোগমূলক শব্দ পরিহার করুন: ${noteBlockedTerms.join(', ')}`
                : undefined
            }
            onChange={(e) => {
              setApprovalNote(e.target.value)
              setApprovedJson(null)
            }}
          />

          <div className="sh-mod-actions sh-no-print">
            <Button
              variant="primary"
              loading={busy}
              disabled={!canApprove}
              onClick={() => void handleApprove()}
            >
              <ShieldCheck size={16} aria-hidden="true" />
              অনুমোদন ও সংরক্ষণ করুন
            </Button>
            <Button
              variant="outline"
              disabled={!approvedJson}
              onClick={() => void handleCopyExport()}
            >
              <Copy size={15} aria-hidden="true" />
              অনুমোদিত প্যাক কপি করুন
            </Button>
            <Button
              variant="outline"
              disabled={!approvedJson}
              onClick={() => window.print()}
            >
              <Printer size={15} aria-hidden="true" />
              প্রিন্ট / PDF সংরক্ষণ
            </Button>
          </div>

          {!approvedJson && (
            <p className="sh-kpi-note" style={{ margin: 0 }}>
              অনুমোদন সম্পন্ন না হওয়া পর্যন্ত এক্সপোর্ট বাটন লক থাকবে।
            </p>
          )}
        </div>
      </div>

      {feedback && (
        <div style={{ marginTop: 12 }}>
          <NoticeBanner
            tone={feedback.tone}
            message={feedback.text}
            onDismiss={() => setFeedback(null)}
          />
        </div>
      )}

      {approvedJson && (
        <div className="sh-mod-section">
          <strong>অনুমোদিত এক্সপোর্ট প্রিভিউ (JSON)</strong>
          <pre className="sh-evp-hash" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
            {approvedJson}
          </pre>
        </div>
      )}
    </Card>
  )
}
