import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTimelineChart } from '../../charts'
import {
  DataSourceFooter,
  LoadingState,
  NoticeBanner,
  SimulatedBadge,
  type AlertLevel,
} from '../../components'
import { ModeratorCaseDetail } from './ModeratorCaseDetail'
import { ModeratorFiltersBar } from './ModeratorFiltersBar'
import { ModeratorQueueList } from './ModeratorQueueList'
import { MOCK_MODERATOR_RESULT } from './mockModeratorData'
import {
  ACTION_TO_BACKEND_DECISION,
  deriveAlertLevel,
  fetchModeratorQueue,
  filterModeratorQueue,
  openCaseFromRadar,
  submitAppealDecision,
  submitCaseDecision,
  submitRadarDecision,
} from './moderatorApi'
import type { ModeratorActionKey, ModeratorQueueItem, QueueFilters } from './types'

const DEFAULT_FILTERS: QueueFilters = {
  level: 'all',
  ageBand: 'all',
  region: 'all',
  appealFilter: 'all',
}

type ModeratorQueuePageProps = {
  onInspectEvidencePack?: (caseId: string) => void
}

export function ModeratorQueuePage({ onInspectEvidencePack }: ModeratorQueuePageProps) {
  const queryClient = useQueryClient()
  const [filters, setFilters] = useState<QueueFilters>(DEFAULT_FILTERS)
  const [selectedQueueId, setSelectedQueueId] = useState<string | null>(null)
  const [localOverrides, setLocalOverrides] = useState<Record<string, ModeratorQueueItem>>({})
  const [banner, setBanner] = useState<{ tone: 'success' | 'warning' | 'error'; text: string } | null>(
    null,
  )
  const [busy, setBusy] = useState(false)

  const queueQuery = useQuery({
    queryKey: ['moderator-queue'],
    queryFn: fetchModeratorQueue,
    retry: 1,
  })

  const result = queueQuery.data ?? MOCK_MODERATOR_RESULT
  const mergedItems = result.items.map((item) => localOverrides[item.queueId] ?? item)
  const filteredItems = filterModeratorQueue(mergedItems, filters)
  const activeItem =
    filteredItems.find((item) => item.queueId === selectedQueueId) ?? filteredItems[0] ?? null

  function handleSelectLevel(level: AlertLevel) {
    setFilters((prev) => ({
      ...prev,
      level: prev.level === level ? 'all' : level,
    }))
  }

  async function handleOpenCase(item: ModeratorQueueItem) {
    if (!item.transactionId) return
    setBusy(true)
    try {
      if (result.isFallback) {
        setLocalOverrides((prev) => ({
          ...prev,
          [item.queueId]: {
            ...item,
            caseId: `sim-opened-${item.queueId}`,
            status: 'open',
          },
        }))
        setBanner({ tone: 'success', text: 'সিমুলেটেড মোডে পর্যালোচনা মামলা খোলা হয়েছে।' })
      } else {
        const created = await openCaseFromRadar({
          transaction_id: item.transactionId,
          title: item.title,
          summary: item.summary,
        })
        await queryClient.invalidateQueries({ queryKey: ['moderator-queue'] })
        setSelectedQueueId(created.id)
        setBanner({ tone: 'success', text: 'নতুন পর্যালোচনা মামলা খোলা হয়েছে।' })
      }
    } catch (error) {
      setBanner({
        tone: 'error',
        text: error instanceof Error ? error.message : 'মামলা খোলা যায়নি।',
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleDecision(
    caseId: string,
    action: ModeratorActionKey,
    reason: string,
  ) {
    setBusy(true)
    try {
      if (result.isFallback && activeItem) {
        const backendDecision = ACTION_TO_BACKEND_DECISION[action]
        setLocalOverrides((prev) => ({
          ...prev,
          [activeItem.queueId]: {
            ...activeItem,
            status: action === 'watch' ? 'reviewing' : 'resolved',
            decision: backendDecision,
            decisionReason: reason.trim(),
            alertLevel: deriveAlertLevel(
              backendDecision,
              activeItem.indicators.length,
              activeItem.source,
            ),
          },
        }))
        setBanner({ tone: 'success', text: 'সিমুলেটেড মোডে মডারেটর সিদ্ধান্ত সংরক্ষিত হয়েছে।' })
      } else {
        if (activeItem?.alertId === caseId && !activeItem.caseId) {
          await submitRadarDecision(caseId, action, reason)
        } else {
          await submitCaseDecision(caseId, action, reason)
        }
        await queryClient.invalidateQueries({ queryKey: ['moderator-queue'] })
        setBanner({ tone: 'success', text: 'মডারেটর সিদ্ধান্ত নথিভুক্ত হয়েছে।' })
      }
    } catch (error) {
      setBanner({
        tone: 'error',
        text: error instanceof Error ? error.message : 'সিদ্ধান্ত সংরক্ষণ করা যায়নি।',
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleAppealDecision(
    caseId: string,
    upheld: boolean,
    reason: string,
  ) {
    setBusy(true)
    try {
      if (result.isFallback && activeItem?.appeal) {
        setLocalOverrides((prev) => ({
          ...prev,
          [activeItem.queueId]: {
            ...activeItem,
            appeal: {
              ...activeItem.appeal!,
              status: upheld ? 'upheld' : 'rejected',
              decision_reason: reason.trim(),
              reviewed_at: new Date().toISOString(),
            },
          },
        }))
        setBanner({ tone: 'success', text: 'সিমুলেটেড মোডে আপিল সিদ্ধান্ত সংরক্ষিত হয়েছে।' })
      } else {
        await submitAppealDecision(caseId, upheld, reason)
        await queryClient.invalidateQueries({ queryKey: ['moderator-queue'] })
        setBanner({ tone: 'success', text: 'আপিলের সিদ্ধান্ত সংরক্ষিত হয়েছে।' })
      }
    } catch (error) {
      setBanner({
        tone: 'error',
        text: error instanceof Error ? error.message : 'আপিল সিদ্ধান্ত সংরক্ষণ করা যায়নি।',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="sh-public-shell">
      {result.isFallback && <SimulatedBadge variant="banner" />}

      <header className="sh-public-hero">
        <div>
          <span className="sh-badge sh-badge-neutral">মডারেটর কর্মক্ষেত্র · মানব পর্যালোচনা</span>
          <h1 className="sh-public-title">সতর্কতা পর্যালোচনা ও আপিল কিউ</h1>
          <p className="sh-public-subtitle">
            Radar সংকেতগুলো কেবল &ldquo;অস্বাভাবিক ধারা, পর্যালোচনা প্রয়োজন&rdquo; নির্দেশ করে — চূড়ান্ত সিদ্ধান্ত ও কারণ নথিভুক্তি মানব মডারেটরের নিয়ন্ত্রণে।
          </p>
        </div>
      </header>

      {queueQuery.isPending && <LoadingState title="মডারেটর কিউ লোড হচ্ছে…" />}

      {result.fallbackReason && (
        <NoticeBanner tone="warning" message={result.fallbackReason} />
      )}

      {banner && (
        <NoticeBanner
          tone={banner.tone}
          message={banner.text}
          onDismiss={() => setBanner(null)}
        />
      )}

      <AlertTimelineChart
        activeLevel={filters.level === 'all' ? null : filters.level}
        onSelectLevel={handleSelectLevel}
        onSelectPoint={(point) =>
          setBanner({
            tone: 'warning',
            text: `${point.date} তারিখের সংকেত সারসংক্ষেপ: স্বাভাবিক ${point.green}টি, নজরদারি ${point.yellow}টি, অস্বাভাবিক ধারা ${point.orange}টি, উর্ধ্বতন ${point.red}টি।`,
          })
        }
      />

      <ModeratorFiltersBar
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters(DEFAULT_FILTERS)}
      />

      <div className="sh-mod-split">
        <ModeratorQueueList
          items={filteredItems}
          selectedId={activeItem?.queueId ?? null}
          onSelect={(item) => setSelectedQueueId(item.queueId)}
        />
        <ModeratorCaseDetail
          key={activeItem?.queueId ?? 'none'}
          item={activeItem}
          busy={busy}
          onOpenCase={handleOpenCase}
          onSubmitDecision={handleDecision}
          onSubmitAppealDecision={handleAppealDecision}
          onInspectEvidencePack={onInspectEvidencePack}
        />
      </div>

      <DataSourceFooter
        sourceLabel={result.calibrationStatus}
        updatedAt={result.updatedAt}
        simulated={result.isFallback}
        methodologyNote={`স্ক্রিনিং পদ্ধতি: ${result.method}। স্বয়ংক্রিয় সিদ্ধান্ত বন্ধ (automated_decision = false)।`}
      />
    </main>
  )
}
