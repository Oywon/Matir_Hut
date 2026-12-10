import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Info,
  PackageCheck,
  RefreshCw,
} from 'lucide-react'
import type { LotEvent } from '../../api/types'
import { formatTimestamp } from '../../i18n/format'
import { LotStatusBadge } from '../farmer/LotStatusBadge'
import {
  extractStatusTransition,
  hasValidTimestamp,
  isKnownTimelineEventType,
  resolveEventActorRole,
  sanitizeEventType,
  sortEventsChronologically,
} from './lotTimelineUtils'

export interface LotTimelineProps {
  events: readonly LotEvent[]
  isLoading?: boolean
  isError?: boolean
  onRetry?: () => void
  farmerId?: string | null
  buyerId?: string | null
}

function TimelineEventIcon({ eventType }: { eventType: string }) {
  switch (eventType) {
    case 'submitted':
      return <Clock size={16} aria-hidden="true" />
    case 'buyer_confirmed':
      return <CheckCircle2 size={16} aria-hidden="true" />
    case 'buyer_disputed':
    case 'case_opened':
      return <AlertTriangle size={16} aria-hidden="true" />
    case 'verified_lot_created':
    case 'inventory_declared':
    case 'stock_release':
    case 'stock_loss':
      return <PackageCheck size={16} aria-hidden="true" />
    case 'evidence_submitted':
    case 'evidence_file_submitted':
    case 'case_decided':
    case 'appeal_submitted':
    case 'appeal_decided':
      return <FileText size={16} aria-hidden="true" />
    default:
      return <Info size={16} aria-hidden="true" />
  }
}

export function LotTimeline({
  events,
  isLoading = false,
  isError = false,
  onRetry,
  farmerId,
  buyerId,
}: LotTimelineProps) {
  const { t, i18n } = useTranslation()
  const headingId = useId()
  const language = i18n.language || 'bn'

  const sortedEvents = useMemo(() => sortEventsChronologically(events), [events])

  return (
    <section className="content-card lot-timeline-card" aria-labelledby={headingId}>
      <div className="lot-timeline-header">
        <div>
          <h2 id={headingId}>{t('pages.farmerLots.timeline.title')}</h2>
          <p className="lot-timeline-subtitle">{t('pages.farmerLots.timeline.subtitle')}</p>
        </div>
        <span className="card-title-icon" aria-hidden="true">
          <History size={18} />
        </span>
      </div>

      {isLoading ? (
        <div className="fair-price-skeleton" aria-busy="true" role="status">
          <p className="fair-price-loading-label">{t('pages.farmerLots.timeline.loading')}</p>
          <div className="skeleton-line skeleton-title" />
          <div className="skeleton-line skeleton-body" />
        </div>
      ) : isError ? (
        <div className="state-card-vertical error-state" role="alert">
          <div className="state-header">
            <AlertCircle size={20} aria-hidden="true" />
            <span>{t('pages.farmerLots.timeline.errorMessage')}</span>
          </div>
          {onRetry ? (
            <div className="fair-price-actions">
              <button type="button" className="button button-outline touch-target" onClick={onRetry}>
                <RefreshCw size={15} aria-hidden="true" /> {t('pages.farmerPrice.retry')}
              </button>
            </div>
          ) : null}
        </div>
      ) : sortedEvents.length === 0 ? (
        <div className="lot-timeline-empty" role="status">
          <History size={20} aria-hidden="true" />
          <div>
            <strong>{t('pages.farmerLots.timeline.emptyTitle')}</strong>
            <p>{t('pages.farmerLots.timeline.emptyBody')}</p>
          </div>
        </div>
      ) : (
        <ol className="lot-timeline-list" aria-label={t('pages.farmerLots.timeline.title')}>
          {sortedEvents.map((event) => {
            const safeEventType = sanitizeEventType(event.event_type)
            const eventLabel = isKnownTimelineEventType(safeEventType)
              ? t(`pages.farmerLots.timeline.events.${safeEventType}`)
              : t('pages.farmerLots.timeline.unknownEvent')
            const actorRole = resolveEventActorRole(event, { farmerId, buyerId })
            const actorLabel = t(`pages.farmerLots.timeline.actors.${actorRole}`)
            const formattedTime = formatTimestamp(event.occurred_at, language)
            const validTime = hasValidTimestamp(event.occurred_at)
            const { previousStatus, newStatus } = extractStatusTransition(event)

            return (
              <li key={event.id} className="lot-timeline-item">
                <div className="lot-timeline-marker" aria-hidden="true">
                  <TimelineEventIcon eventType={safeEventType} />
                </div>
                <div className="lot-timeline-content">
                  <div className="lot-timeline-top">
                    <div className="lot-timeline-title-group">
                      <strong className="lot-timeline-event-title">{eventLabel}</strong>
                      <code className="timeline-event-code" aria-label={t('pages.farmerLots.timeline.eventTypeLabel')}>
                        {safeEventType}
                      </code>
                    </div>
                    {validTime && formattedTime ? (
                      <time className="lot-timeline-time" dateTime={event.occurred_at ?? undefined}>
                        {formattedTime}
                      </time>
                    ) : (
                      <span className="lot-timeline-time lot-timeline-time-missing">
                        {t('pages.farmerLots.timeline.timestampUnavailable')}
                      </span>
                    )}
                  </div>

                  <dl className="lot-timeline-meta">
                    <div className="lot-timeline-meta-pair">
                      <dt>{t('pages.farmerLots.timeline.actorLabel')}</dt>
                      <dd>{actorLabel}</dd>
                    </div>
                    {(previousStatus || newStatus) ? (
                      <div className="lot-timeline-meta-pair">
                        <dt>{t('pages.farmerLots.timeline.statusTransitionLabel')}</dt>
                        <dd className="lot-timeline-transition">
                          {previousStatus ? <LotStatusBadge status={previousStatus} /> : null}
                          {previousStatus && newStatus ? (
                            <ArrowRight size={14} aria-hidden="true" className="timeline-arrow" />
                          ) : null}
                          {newStatus ? <LotStatusBadge status={newStatus} /> : null}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

export default LotTimeline
