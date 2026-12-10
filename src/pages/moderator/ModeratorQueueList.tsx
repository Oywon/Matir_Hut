import { Clock, MapPin } from 'lucide-react'
import {
  AlertBadge,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  SimulatedBadge,
  formatNumberBn,
} from '../../components'
import { CASE_STATUS_LABEL_BN, SOURCE_LABEL_BN, formatAgeLabelBn } from './moderatorApi'
import type { ModeratorQueueItem } from './types'

type ModeratorQueueListProps = {
  items: ModeratorQueueItem[]
  selectedId: string | null
  onSelect: (item: ModeratorQueueItem) => void
}

export function ModeratorQueueList({
  items,
  selectedId,
  onSelect,
}: ModeratorQueueListProps) {
  return (
    <Card>
      <CardHeader
        title="পর্যালোচনা কিউ"
        subtitle="প্রতিটি সংকেত কেবল পর্যালোচনার অনুরোধ — চূড়ান্ত সিদ্ধান্ত মানুষের"
        action={<Badge tone="neutral">{formatNumberBn(items.length)}টি আইটেম</Badge>}
      />

      {!items.length ? (
        <EmptyState
          title="নির্বাচিত ফিল্টারে কোনো সংকেত নেই"
          message="ফিল্টার পরিবর্তন বা রিসেট করে আবার দেখুন।"
        />
      ) : (
        <div className="sh-mod-queue-list" role="listbox" aria-label="মডারেটর কিউ তালিকা">
          {items.map((item) => {
            const selected = item.queueId === selectedId
            return (
              <button
                key={item.queueId}
                type="button"
                role="option"
                aria-selected={selected}
                className="sh-mod-queue-item"
                onClick={() => onSelect(item)}
              >
                <div className="sh-mod-item-top">
                  <AlertBadge level={item.alertLevel} />
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {item.appeal?.status === 'pending' && (
                      <Badge tone="orange">আপিল অপেক্ষমাণ</Badge>
                    )}
                    <Badge tone="neutral">{CASE_STATUS_LABEL_BN[item.status]}</Badge>
                    {item.simulated && <SimulatedBadge variant="pill" />}
                  </div>
                </div>

                <strong>{item.title}</strong>

                <div className="sh-mod-meta-row">
                  <span className="sh-chart-legend-item">
                    <MapPin size={13} aria-hidden="true" />
                    {item.region}
                  </span>
                  <span className="sh-chart-legend-item">
                    <Clock size={13} aria-hidden="true" />
                    {formatAgeLabelBn(item.createdAt)}
                  </span>
                  <span>উৎস: {SOURCE_LABEL_BN[item.source]}</span>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </Card>
  )
}
