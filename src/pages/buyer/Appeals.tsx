import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  HelpCircle,
  Info,
  Plus,
  RefreshCw,
  Scale,
  SearchCheck,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react'
import { ApiError } from '../../api/client'
import { getApiErrorMessage } from '../../api/errorMessages'
import type { Appeal } from '../../api/types'
import {
  useBuyerAlertsQuery,
  useMarkNotificationReadMutation,
  useNotificationsQuery,
  usePostAppealMutation,
} from '../../api/useApi'
import { useToast } from '../../app/useToast'
import { useAuth } from '../../app/useAuth'
import { formatTimestamp, formatNumericDisplay } from '../../i18n/format'
import { AppShell } from '../../layout/AppShell'
import { AppealModal } from './AppealModal'
import { extractAlertCaseId, getAlertIdentifier, MAX_APPEAL_REASON_LENGTH } from './appealUtils'

const KNOWN_APPEAL_STATUSES = [
  'pending',
  'under_review',
  'resolved',
  'upheld',
  'rejected',
] as const

type KnownAppealStatus = (typeof KNOWN_APPEAL_STATUSES)[number]

function isKnownAppealStatus(status: string): status is KnownAppealStatus {
  return (KNOWN_APPEAL_STATUSES as readonly string[]).includes(status)
}

const APPEAL_STATUS_CLASS: Record<KnownAppealStatus | 'unknown', string> = {
  pending: 'status-pending',
  under_review: 'status-released',
  resolved: 'status-confirmed',
  upheld: 'status-confirmed',
  rejected: 'status-rejected',
  unknown: 'status-unknown',
}

function AppealStatusBadge({ status }: { status: string }) {
  const { t } = useTranslation()
  const key = isKnownAppealStatus(status) ? status : 'unknown'

  let icon = <HelpCircle size={13} aria-hidden="true" />
  if (key === 'pending') {
    icon = <Clock size={13} aria-hidden="true" />
  } else if (key === 'under_review') {
    icon = <SearchCheck size={13} aria-hidden="true" />
  } else if (key === 'resolved' || key === 'upheld') {
    icon = <CheckCircle2 size={13} aria-hidden="true" />
  } else if (key === 'rejected') {
    icon = <XCircle size={13} aria-hidden="true" />
  }

  return (
    <span className={`pill lot-status-badge ${APPEAL_STATUS_CLASS[key]}`}>
      {icon}
      <span>{t(`pages.buyerAppeals.statuses.${key}`)}</span>
    </span>
  )
}

export function Appeals({ initialAppeals = [] }: { initialAppeals?: Appeal[] }) {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()

  const notificationsQuery = useNotificationsQuery(Boolean(user))
  const markReadMutation = useMarkNotificationReadMutation()

  const [isModalOpen, setIsModalOpen] = useState(false)
  const alertsQuery = useBuyerAlertsQuery(isModalOpen && Boolean(user))
  const postAppealMutation = usePostAppealMutation()

  const [selectedAlertId, setSelectedAlertId] = useState('')
  const [reason, setReason] = useState('')
  const [validationError, setValidationError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [notice, setNotice] = useState('')
  const [markingId, setMarkingId] = useState<string | null>(null)
  const [submittedAppeals, setSubmittedAppeals] = useState<Appeal[]>(initialAppeals)

  const submitLockRef = useRef(false)
  const openModalButtonRef = useRef<HTMLButtonElement | null>(null)

  const language = i18n.language || 'bn'
  const buyerId = user?.id

  const visibleNotifications = useMemo(() => {
    const list = Array.isArray(notificationsQuery.data) ? notificationsQuery.data : []
    return list.filter((item) => !item.user_id || (buyerId && item.user_id === buyerId))
  }, [notificationsQuery.data, buyerId])

  const visibleAlerts = useMemo(() => {
    const list = Array.isArray(alertsQuery.data) ? alertsQuery.data : []
    return list.filter((item) => {
      if (item.kind !== 'notification') return false
      return !item.user_id || (buyerId && item.user_id === buyerId)
    })
  }, [alertsQuery.data, buyerId])

  const visibleAppeals = useMemo(() => {
    return submittedAppeals.filter(
      (appeal) => !appeal.appellant_id || (buyerId && appeal.appellant_id === buyerId),
    )
  }, [submittedAppeals, buyerId])

  const notifError = notificationsQuery.error instanceof ApiError ? notificationsQuery.error : null
  const isNotifUnauthorized = notifError?.status === 401 || notifError?.status === 403

  function handleOpenModal() {
    setValidationError('')
    setSubmitError('')
    setIsModalOpen(true)
  }

  function handleSelectAlert(alertId: string) {
    setSelectedAlertId(alertId)
    setValidationError('')
    setSubmitError('')
  }

  function handleReasonChange(value: string) {
    setReason(value)
    if (validationError && value.trim()) {
      setValidationError('')
    }
  }

  async function handleMarkRead(notificationId: string) {
    if (markingId || markReadMutation.isPending) return
    setMarkingId(notificationId)
    try {
      await markReadMutation.mutateAsync(notificationId)
      toast.success(t('toasts.notificationMarkedRead'), {
        dedupeKey: `mark-read-${notificationId}`,
      })
    } catch (err) {
      toast.error(getApiErrorMessage(err, { t }), {
        dedupeKey: `mark-read-error-${notificationId}`,
      })
    } finally {
      setMarkingId(null)
    }
  }

  async function handleAppealSubmit() {
    if (submitLockRef.current || postAppealMutation.isPending) {
      return
    }

    const selectedAlert = visibleAlerts.find(
      (item) => getAlertIdentifier(item) === selectedAlertId,
    )
    if (!selectedAlert) {
      setValidationError(t('pages.buyerAppeals.alertRequired'))
      return
    }

    const caseId = extractAlertCaseId(selectedAlert)
    if (!caseId) {
      setValidationError(t('pages.buyerAppeals.alertMissingCaseId'))
      return
    }

    const trimmedReason = reason.trim()
    if (!trimmedReason) {
      setValidationError(t('pages.buyerAppeals.reasonRequired'))
      return
    }
    if (trimmedReason.length > MAX_APPEAL_REASON_LENGTH) {
      setValidationError(
        t('pages.buyerAppeals.reasonTooLong', {
          max: formatNumericDisplay(MAX_APPEAL_REASON_LENGTH, language),
        }),
      )
      return
    }

    setValidationError('')
    setSubmitError('')
    setNotice('')
    submitLockRef.current = true

    try {
      const created = await postAppealMutation.mutateAsync({
        caseId,
        reason: trimmedReason,
      })
      setSubmittedAppeals((prev) => [created, ...prev])
      setIsModalOpen(false)
      setSelectedAlertId('')
      setReason('')
      setNotice(t('pages.buyerAppeals.successNotice'))
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401 || error.status === 403) {
          setSubmitError(t('pages.buyerAppeals.unauthorizedError'))
        } else if (error.status === 409) {
          setSubmitError(t('pages.buyerAppeals.conflictError'))
        } else if (error.status === 404) {
          setSubmitError(t('pages.buyerAppeals.notFoundError'))
        } else if (error.status === 400 || error.status === 422) {
          setSubmitError(t('pages.buyerAppeals.validationError'))
        } else if (error.isNetworkError || error.status === 0) {
          setSubmitError(t('pages.buyerAppeals.networkError'))
        } else {
          setSubmitError(t('pages.buyerAppeals.serverError'))
        }
      } else {
        setSubmitError(t('pages.buyerAppeals.networkError'))
      }
    } finally {
      submitLockRef.current = false
    }
  }

  return (
    <AppShell>
      <main className="container market-main buyer-appeals-page">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.buyerAppeals.eyebrow')}</span>
            <h1>{t('pages.buyerAppeals.title')}</h1>
            <p>{t('pages.buyerAppeals.subtitle')}</p>
          </div>
          <div className="buyer-appeals-header-actions">
            <button
              type="button"
              className="button button-outline touch-target"
              onClick={() => void notificationsQuery.refetch()}
              disabled={notificationsQuery.isFetching}
            >
              <RefreshCw size={16} aria-hidden="true" /> {t('pages.buyerAppeals.refreshButton')}
            </button>
            <button
              ref={openModalButtonRef}
              type="button"
              className="button button-primary touch-target"
              onClick={handleOpenModal}
            >
              <Plus size={16} aria-hidden="true" /> {t('pages.buyerAppeals.newAppealButton')}
            </button>
          </div>
        </div>

        {notice ? (
          <div className="notice-banner" role="status">
            <Check size={17} aria-hidden="true" />
            <span>{notice}</span>
            <button
              type="button"
              className="touch-target"
              onClick={() => setNotice('')}
              aria-label={t('common.dismiss')}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        ) : null}

        <section
          className="content-card buyer-appeals-section"
          aria-labelledby="buyer-appeals-heading"
        >
          <div className="card-title-row">
            <div>
              <h2 id="buyer-appeals-heading">{t('pages.buyerAppeals.appealsTitle')}</h2>
              <p>{t('pages.buyerAppeals.appealsSubtitle')}</p>
            </div>
            <span className="card-title-icon" aria-hidden="true">
              <Scale size={19} />
            </span>
          </div>

          <div className="dispute-attachment-note" role="status">
            <Info size={16} aria-hidden="true" />
            <div>
              <strong>{t('pages.buyerAppeals.appealsUnavailableTitle')}</strong>
              <p className="buyer-appeals-note-body">
                {t('pages.buyerAppeals.appealsUnavailableBody')}
              </p>
            </div>
          </div>

          {visibleAppeals.length === 0 ? (
            <div className="lot-timeline-empty" role="status">
              <Scale size={20} aria-hidden="true" />
              <div>
                <strong>{t('pages.buyerAppeals.appealsEmptyTitle')}</strong>
                <p>{t('pages.buyerAppeals.appealsEmptyBody')}</p>
              </div>
            </div>
          ) : (
            <ul className="buyer-appeals-list">
              {visibleAppeals.map((appeal) => (
                <li key={appeal.id} className="buyer-appeal-card">
                  <div className="pending-lot-header">
                    <div>
                      <strong>
                        {t('pages.buyerAppeals.appealIdLabel')}: <code>{appeal.id}</code>
                      </strong>
                      <small className="pending-lot-id">
                        {t('pages.buyerAppeals.caseIdLabel')}: <code>{appeal.case_id}</code>
                      </small>
                    </div>
                    <AppealStatusBadge status={appeal.status} />
                  </div>

                  <dl className="pending-lot-grid">
                    <div className="lot-detail-field">
                      <dt>{t('pages.buyerAppeals.appealReasonLabel')}</dt>
                      <dd>{appeal.reason}</dd>
                    </div>
                    <div className="lot-detail-field">
                      <dt>{t('pages.buyerAppeals.submittedAtLabel')}</dt>
                      <dd>
                        {formatTimestamp(appeal.created_at, language) ??
                          t('pages.buyerAppeals.unavailableValue')}
                      </dd>
                    </div>
                    {appeal.decision_reason ? (
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerAppeals.decisionReasonLabel')}</dt>
                        <dd>{appeal.decision_reason}</dd>
                      </div>
                    ) : null}
                  </dl>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          className="content-card buyer-appeals-section"
          aria-labelledby="buyer-notifications-heading"
        >
          <div className="card-title-row">
            <div>
              <h2 id="buyer-notifications-heading">{t('pages.buyerAppeals.notificationsTitle')}</h2>
              <p>{t('pages.buyerAppeals.notificationsSubtitle')}</p>
            </div>
            <span className="card-title-icon" aria-hidden="true">
              <Bell size={19} />
            </span>
          </div>

          {notificationsQuery.isPending ? (
            <div className="fair-price-skeleton" aria-busy="true" role="status">
              <p className="fair-price-loading-label">
                {t('pages.buyerAppeals.notificationsLoading')}
              </p>
              <div className="skeleton-line skeleton-title" />
              <div className="skeleton-line skeleton-body" />
            </div>
          ) : notificationsQuery.isError ? (
            <div className="state-card-vertical error-state" role="alert">
              <div className="state-header">
                {isNotifUnauthorized ? (
                  <ShieldAlert size={20} aria-hidden="true" />
                ) : (
                  <AlertCircle size={20} aria-hidden="true" />
                )}
                <strong>{t('common.errorTitle')}</strong>
              </div>
              <p className="state-description">
                {isNotifUnauthorized
                  ? t('pages.buyerAppeals.notificationsUnauthorized')
                  : t('pages.buyerAppeals.notificationsError')}
              </p>
              <div className="fair-price-actions">
                <button
                  type="button"
                  className="button button-primary touch-target"
                  onClick={() => void notificationsQuery.refetch()}
                >
                  <RefreshCw size={16} aria-hidden="true" /> {t('pages.farmerPrice.retry')}
                </button>
              </div>
            </div>
          ) : visibleNotifications.length === 0 ? (
            <div className="lot-timeline-empty" role="status">
              <Bell size={20} aria-hidden="true" />
              <div>
                <strong>{t('pages.buyerAppeals.notificationsEmptyTitle')}</strong>
                <p>{t('pages.buyerAppeals.notificationsEmptyBody')}</p>
              </div>
            </div>
          ) : (
            <>
              <p className="lots-count-summary">
                {t('pages.buyerAppeals.notificationsCount', {
                  count: formatNumericDisplay(visibleNotifications.length, language),
                })}
              </p>
              <ul className="buyer-appeals-list">
                {visibleNotifications.map((item) => {
                  const isRead = Boolean(item.read_at)
                  const isThisMarking = markingId === item.id
                  const receivedAt =
                    formatTimestamp(item.created_at, language) ??
                    t('pages.buyerAppeals.unavailableValue')

                  return (
                    <li key={item.id} className="buyer-appeal-card">
                      <div className="pending-lot-header">
                        <div>
                          <strong>{item.title}</strong>
                          <small className="pending-lot-id">{receivedAt}</small>
                        </div>
                        <span
                          className={`pill lot-status-badge ${isRead ? 'status-confirmed' : 'status-pending'}`}
                        >
                          {isRead ? (
                            <CheckCircle2 size={13} aria-hidden="true" />
                          ) : (
                            <Clock size={13} aria-hidden="true" />
                          )}
                          <span>
                            {isRead
                              ? t('pages.buyerAppeals.readBadge')
                              : t('pages.buyerAppeals.unreadBadge')}
                          </span>
                        </span>
                      </div>

                      <p className="buyer-notification-message">{item.message}</p>

                      {!isRead ? (
                        <div className="pending-lot-actions">
                          <button
                            type="button"
                            className="button button-outline touch-target"
                            onClick={() => void handleMarkRead(item.id)}
                            disabled={Boolean(markingId) || markReadMutation.isPending}
                            aria-busy={isThisMarking}
                          >
                            {isThisMarking
                              ? t('pages.buyerAppeals.markingReadButton')
                              : t('pages.buyerAppeals.markReadButton')}
                          </button>
                        </div>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </section>

        <AppealModal
          isOpen={isModalOpen}
          alerts={visibleAlerts}
          isLoadingAlerts={alertsQuery.isPending}
          isAlertsError={alertsQuery.isError}
          onRetryAlerts={() => void alertsQuery.refetch()}
          selectedAlertId={selectedAlertId}
          onSelectAlert={handleSelectAlert}
          reason={reason}
          onReasonChange={handleReasonChange}
          validationError={validationError}
          submitError={submitError}
          isSubmitting={postAppealMutation.isPending}
          onClose={() => {
            if (!postAppealMutation.isPending) {
              setIsModalOpen(false)
            }
          }}
          onSubmit={() => void handleAppealSubmit()}
          triggerRef={openModalButtonRef}
        />
      </main>
    </AppShell>
  )
}

export default Appeals
