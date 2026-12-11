import { useState, type FormEvent } from 'react'
import { FileSearch, Scale, ShieldCheck } from 'lucide-react'
import {
  AlertBadge,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  SimulatedBadge,
  TextareaField,
  formatNumberBn,
} from '../../components'
import {
  CASE_STATUS_LABEL_BN,
  DECISION_LABEL_BN,
  SOURCE_LABEL_BN,
  formatAgeLabelBn,
} from './moderatorApi'
import type { ModeratorActionKey, ModeratorQueueItem } from './types'

type ModeratorCaseDetailProps = {
  item: ModeratorQueueItem | null
  busy?: boolean
  onOpenCase?: (item: ModeratorQueueItem) => Promise<void>
  onSubmitDecision: (caseId: string, action: ModeratorActionKey, reason: string) => Promise<void>
  onSubmitAppealDecision: (caseId: string, upheld: boolean, reason: string) => Promise<void>
  onInspectEvidencePack?: (caseId: string) => void
}

export function ModeratorCaseDetail({
  item,
  busy = false,
  onOpenCase,
  onSubmitDecision,
  onSubmitAppealDecision,
  onInspectEvidencePack,
}: ModeratorCaseDetailProps) {
  const [decisionNote, setDecisionNote] = useState('')
  const [decisionError, setDecisionError] = useState('')
  const [appealNote, setAppealNote] = useState('')
  const [appealError, setAppealError] = useState('')

  if (!item) {
    return (
      <Card>
        <EmptyState
          title="বিস্তারিত দেখতে একটি আইটেম নির্বাচন করুন"
          message="বাম পাশের তালিকা থেকে যেকোনো সংকেত বা মামলা নির্বাচন করলে এখানে প্রমাণ ও সিদ্ধান্তের ফর্ম দেখা যাবে।"
        />
      </Card>
    )
  }

  async function handleDecision(action: ModeratorActionKey) {
    const reviewId = item?.caseId ?? item?.alertId
    if (!reviewId) return
    if (decisionNote.trim().length < 10) {
      setDecisionError('সিদ্ধান্তের কারণ বা নোট কমপক্ষে ১০ অক্ষরের হতে হবে।')
      return
    }
    setDecisionError('')
    await onSubmitDecision(reviewId, action, decisionNote)
    setDecisionNote('')
  }

  async function handleAppeal(e: FormEvent, upheld: boolean) {
    e.preventDefault()
    if (!item?.caseId) return
    if (appealNote.trim().length < 10) {
      setAppealError('আপিল সিদ্ধান্তের কারণ কমপক্ষে ১০ অক্ষরের হতে হবে।')
      return
    }
    setAppealError('')
    await onSubmitAppealDecision(item.caseId, upheld, appealNote)
    setAppealNote('')
  }

  const canDecide = Boolean(item.caseId || (item.alertId && !item.transactionId)) && (item.status === 'open' || item.status === 'reviewing')

  return (
    <Card>
      <CardHeader
        title={item.title}
        subtitle={`${item.region} · ${formatAgeLabelBn(item.createdAt)} · উৎস: ${SOURCE_LABEL_BN[item.source]}`}
        action={<AlertBadge level={item.alertLevel} />}
      />

      <div className="sh-mod-meta-row" style={{ marginBottom: 12 }}>
        <Badge tone="neutral">অবস্থা: {CASE_STATUS_LABEL_BN[item.status]}</Badge>
        {item.decision && <Badge tone="info">সিদ্ধান্ত: {DECISION_LABEL_BN[item.decision]}</Badge>}
        {item.simulated && <SimulatedBadge variant="pill" />}
      </div>

      <p style={{ margin: '0 0 12px', fontSize: 14, lineHeight: 1.65 }}>{item.summary}</p>

      {item.caseId && onInspectEvidencePack && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => onInspectEvidencePack(item.caseId!)}
        >
          <FileSearch size={15} aria-hidden="true" />
          প্রমাণ প্যাক দেখুন (Evidence Pack)
        </Button>
      )}

      <div className="sh-mod-section">
        <strong>সক্রিয় পর্যবেক্ষণ নির্দেশক (Radar Indicators)</strong>
        {!item.indicators.length ? (
          <p className="sh-kpi-note" style={{ margin: 0 }}>
            কোনো স্বয়ংক্রিয় Radar নির্দেশক যুক্ত নেই।
          </p>
        ) : (
          <ul className="sh-plain-list">
            {item.indicators.map((ind) => (
              <li key={ind}>{ind}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="sh-mod-section">
        <strong>জমাকৃত প্রমাণ ({formatNumberBn(item.evidence.length)}টি)</strong>
        {!item.evidence.length ? (
          <p className="sh-kpi-note" style={{ margin: 0 }}>
            এখনো কোনো প্রমাণ বা রেফারেন্স যোগ করা হয়নি।
          </p>
        ) : (
          <ul className="sh-plain-list">
            {item.evidence.map((ev) => (
              <li key={ev.id}>
                [{ev.evidence_type}] {ev.description}
              </li>
            ))}
          </ul>
        )}
      </div>

      {!item.caseId && item.transactionId && onOpenCase && (
        <div className="sh-mod-section">
          <p className="sh-kpi-note" style={{ margin: 0 }}>
            এই Radar সংকেতের জন্য এখনো আনুষ্ঠানিক পর্যালোচনা মামলা খোলা হয়নি।
          </p>
          <div>
            <Button
              size="sm"
              variant="primary"
              loading={busy}
              onClick={() => void onOpenCase(item)}
            >
              <ShieldCheck size={15} aria-hidden="true" />
              পর্যালোচনা মামলা খুলুন
            </Button>
          </div>
        </div>
      )}

      {canDecide && (
        <div className="sh-mod-section">
          <TextareaField
            label="মডারেটরের সিদ্ধান্ত নোট (আবশ্যক, কমপক্ষে ১০ অক্ষর)"
            placeholder="প্রমাণ, স্থানীয় প্রেক্ষাপট ও সম্ভাব্য স্বাভাবিক কারণ যাচাইয়ের নোট লিখুন…"
            value={decisionNote}
            error={decisionError}
            onChange={(e) => {
              setDecisionNote(e.target.value)
              if (decisionError) setDecisionError('')
            }}
          />
          <div className="sh-mod-actions">
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void handleDecision('explained')}
            >
              ব্যাখ্যা গৃহীত (Explained)
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void handleDecision('watch')}
            >
              নজরদারি / আরও তথ্য (Watch)
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={busy}
              onClick={() => void handleDecision('escalate')}
            >
              উর্ধ্বতন পর্যালোচনা (Escalate)
            </Button>
          </div>
        </div>
      )}

      {item.decisionReason && !canDecide && (
        <div className="sh-mod-section">
          <strong>নথিভুক্ত সিদ্ধান্তের নোট</strong>
          <p style={{ margin: 0, fontSize: 13 }}>{item.decisionReason}</p>
        </div>
      )}

      {item.appeal && (
        <div className="sh-mod-section">
          <div className="sh-mod-item-top">
            <span className="sh-chart-legend-item">
              <Scale size={15} aria-hidden="true" />
              <strong>আপিল আবেদন</strong>
            </span>
            <Badge
              tone={
                item.appeal.status === 'pending'
                  ? 'orange'
                  : item.appeal.status === 'upheld'
                    ? 'green'
                    : 'neutral'
              }
            >
              {item.appeal.status === 'pending'
                ? 'অপেক্ষমাণ'
                : item.appeal.status === 'upheld'
                  ? 'আপিল গৃহীত'
                  : 'আপিল খারিজ'}
            </Badge>
          </div>

          <p style={{ margin: 0, fontSize: 13 }}>{item.appeal.reason}</p>

          {item.appeal.status === 'pending' && item.caseId ? (
            <form className="sh-alert-list" onSubmit={(e) => void handleAppeal(e, true)}>
              <TextareaField
                label="আপিল সিদ্ধান্তের নোট (আবশ্যক, কমপক্ষে ১০ অক্ষর)"
                placeholder="আপিল গ্রহণের বা খারিজের নিরপেক্ষ কারণ লিখুন…"
                value={appealNote}
                error={appealError}
                onChange={(e) => {
                  setAppealNote(e.target.value)
                  if (appealError) setAppealError('')
                }}
              />
              <div className="sh-mod-actions">
                <Button size="sm" variant="primary" type="submit" disabled={busy}>
                  আপিল গ্রহণ করুন (Uphold)
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={(e) => void handleAppeal(e, false)}
                >
                  আপিল খারিজ করুন (Dismiss)
                </Button>
              </div>
            </form>
          ) : (
            item.appeal.decision_reason && (
              <p className="sh-kpi-note" style={{ margin: 0 }}>
                আপিল নোট: {item.appeal.decision_reason}
              </p>
            )
          )}
        </div>
      )}
    </Card>
  )
}
