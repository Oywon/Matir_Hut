import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CircleHelp,
  Info,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react'
import { ApiError } from '../../api/client'
import {
  useBuyersQuery,
  useDisputeLotMutation,
  useFarmerLotQuery,
  useTransactionHistoryQuery,
} from '../../api/useApi'
import { useAuth } from '../../app/useAuth'
import { formatCurrency, formatDate, formatNumericDisplay, formatTimestamp } from '../../i18n/format'
import { AppShell } from '../../layout/AppShell'
import { LotTimeline } from '../shared/LotTimeline'
import { DisputeModal } from './DisputeModal'
import { LotStatusBadge } from './LotStatusBadge'
import {
  canFarmerDisputeLot,
  isValidLotRouteId,
  MAX_DISPUTE_REASON_LENGTH,
  resolveBuyerDisplayName,
} from './lotStatus'

export function LotDetail() {
  const { t, i18n } = useTranslation()
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()

  const trimmedId = id?.trim()
  const isValidId = isValidLotRouteId(trimmedId)

  const lotQuery = useFarmerLotQuery(trimmedId, Boolean(user && isValidId))
  const buyersQuery = useBuyersQuery(Boolean(user && isValidId))
  const historyQuery = useTransactionHistoryQuery(
    trimmedId,
    Boolean(user && isValidId && lotQuery.isSuccess),
  )
  const disputeMutation = useDisputeLotMutation()

  const [isDisputeOpen, setIsDisputeOpen] = useState(false)
  const [disputeReason, setDisputeReason] = useState('')
  const [validationError, setValidationError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [disputeNotice, setDisputeNotice] = useState('')

  const disputeButtonRef = useRef<HTMLButtonElement | null>(null)
  const submittingLockRef = useRef(false)

  const buyerNameMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const buyer of buyersQuery.data ?? []) {
      map.set(buyer.id, buyer.name)
    }
    return map
  }, [buyersQuery.data])

  const language = i18n.language || 'bn'
  const apiError = lotQuery.error instanceof ApiError ? lotQuery.error : null
  const isNotFound = apiError?.status === 404
  const isUnauthorized = apiError?.status === 401 || apiError?.status === 403
  const lot = lotQuery.data

  const canDispute = canFarmerDisputeLot(lot, user)

  function handleOpenDisputeModal() {
    setValidationError('')
    setSubmitError('')
    setIsDisputeOpen(true)
  }

  function handleReasonChange(value: string) {
    setDisputeReason(value)
    if (validationError && value.trim()) {
      setValidationError('')
    }
  }

  async function handleDisputeSubmit() {
    if (!lot || !canDispute || submittingLockRef.current || disputeMutation.isPending) {
      return
    }

    const trimmedReason = disputeReason.trim()
    if (!trimmedReason) {
      setValidationError(t('pages.farmerLots.dispute.reasonRequired'))
      return
    }
    if (trimmedReason.length > MAX_DISPUTE_REASON_LENGTH) {
      setValidationError(
        t('pages.farmerLots.dispute.reasonTooLong', {
          max: formatNumericDisplay(MAX_DISPUTE_REASON_LENGTH, language),
        }),
      )
      return
    }

    setValidationError('')
    setSubmitError('')
    submittingLockRef.current = true

    try {
      const updated = await disputeMutation.mutateAsync({
        transactionId: lot.id,
        reason: trimmedReason,
      })
      if (!updated || typeof updated.status !== 'string') {
        setSubmitError(t('pages.farmerLots.dispute.serverError'))
        return
      }
      setIsDisputeOpen(false)
      setDisputeReason('')
      setDisputeNotice(t('pages.farmerLots.dispute.successNotice'))
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.isNetworkError) {
          setSubmitError(t('pages.farmerLots.dispute.networkError'))
        } else if (error.status === 401 || error.status === 403) {
          setSubmitError(t('pages.farmerLots.dispute.unauthorizedError'))
        } else if (error.status === 409) {
          setSubmitError(t('pages.farmerLots.dispute.conflictError'))
        } else if (error.status === 400 || error.status === 422) {
          setSubmitError(t('pages.farmerLots.dispute.validationError'))
        } else {
          setSubmitError(t('pages.farmerLots.dispute.serverError'))
        }
      } else {
        setSubmitError(t('pages.farmerLots.dispute.serverError'))
      }
    } finally {
      submittingLockRef.current = false
    }
  }

  return (
    <AppShell>
      <main className="container market-main lot-detail-page">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.farmerLots.detail.eyebrow')}</span>
            <h1>{t('pages.farmerLots.detail.title')}</h1>
            <p>{t('pages.farmerLots.detail.subtitle')}</p>
          </div>
          <Link to="/farmer/lots" className="button button-outline touch-target">
            <ArrowLeft size={16} aria-hidden="true" /> {t('pages.farmerLots.detail.backToLots')}
          </Link>
        </div>

        {disputeNotice ? (
          <div className="notice-banner" role="status">
            <Check size={17} aria-hidden="true" />
            <span>{disputeNotice}</span>
            <button
              type="button"
              className="touch-target"
              onClick={() => setDisputeNotice('')}
              aria-label={t('common.dismiss')}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {!isValidId ? (
          <section className="content-card state-card-vertical error-state" role="alert">
            <div className="state-header">
              <AlertCircle size={22} aria-hidden="true" />
              <h2>{t('pages.farmerLots.detail.invalidIdTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.farmerLots.detail.invalidIdBody')}</p>
            <div className="fair-price-actions">
              <Link to="/farmer/lots" className="button button-primary touch-target">
                <ArrowLeft size={16} aria-hidden="true" /> {t('pages.farmerLots.detail.backToLots')}
              </Link>
            </div>
          </section>
        ) : lotQuery.isPending ? (
          <section className="content-card fair-price-skeleton" aria-busy="true" role="status">
            <p className="fair-price-loading-label">{t('pages.farmerLots.loading')}</p>
            <div className="skeleton-line skeleton-title" />
            <div className="skeleton-line skeleton-body" />
          </section>
        ) : isNotFound ? (
          <section className="content-card state-card-vertical" role="status">
            <div className="state-header">
              <CircleHelp size={22} aria-hidden="true" />
              <h2>{t('pages.farmerLots.detail.notFoundTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.farmerLots.detail.notFoundBody')}</p>
            <div className="fair-price-actions">
              <Link to="/farmer/lots" className="button button-primary touch-target">
                <ArrowLeft size={16} aria-hidden="true" /> {t('pages.farmerLots.detail.backToLots')}
              </Link>
            </div>
          </section>
        ) : isUnauthorized ? (
          <section className="content-card state-card-vertical error-state" role="alert">
            <div className="state-header">
              <ShieldAlert size={22} aria-hidden="true" />
              <h2>{t('pages.farmerLots.detail.unauthorizedTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.farmerLots.detail.unauthorizedBody')}</p>
            <div className="fair-price-actions">
              <Link to="/farmer/lots" className="button button-primary touch-target">
                <ArrowLeft size={16} aria-hidden="true" /> {t('pages.farmerLots.detail.backToLots')}
              </Link>
            </div>
          </section>
        ) : lotQuery.isError ? (
          <section className="content-card state-card-vertical error-state" role="alert">
            <div className="state-header">
              <AlertCircle size={22} aria-hidden="true" />
              <h2>{t('common.errorTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.farmerLots.detail.errorMessage')}</p>
            <div className="fair-price-actions">
              <button
                type="button"
                className="button button-primary touch-target"
                onClick={() => void lotQuery.refetch()}
              >
                <RefreshCw size={16} aria-hidden="true" /> {t('pages.farmerPrice.retry')}
              </button>
              <Link to="/farmer/lots" className="button button-outline touch-target">
                <ArrowLeft size={16} aria-hidden="true" /> {t('pages.farmerLots.detail.backToLots')}
              </Link>
            </div>
          </section>
        ) : lot ? (
          <>
            <section className="content-card lot-detail-card" aria-label={t('pages.farmerLots.detail.title')}>
              <div className="lot-detail-top">
                <div>
                  <span className="fair-meta-label">{t('pages.farmerLots.colLotId')}</span>
                  <h2 className="lot-detail-id">{lot.id}</h2>
                </div>
                <LotStatusBadge status={lot.status} />
              </div>

              <dl className="lot-detail-grid">
                <div className="lot-detail-field">
                  <dt>{t('pages.farmerLots.colCrop')}</dt>
                  <dd>{lot.crop === 'onion' ? t('pages.farmerPrice.cropOnion') : lot.crop}</dd>
                </div>
                <div className="lot-detail-field">
                  <dt>{t('pages.farmerLots.colQuantity')}</dt>
                  <dd>
                    {formatNumericDisplay(lot.quantity_kg, language)} {t('pages.farmerPrice.perKg')}
                  </dd>
                </div>
                <div className="lot-detail-field">
                  <dt>{t('pages.farmerLots.colPrice')}</dt>
                  <dd>
                    {formatCurrency(lot.price_per_kg, language) ??
                      `৳ ${formatNumericDisplay(lot.price_per_kg, language)}`}{' '}
                    / {t('pages.farmerPrice.perKg')}
                  </dd>
                </div>
                <div className="lot-detail-field">
                  <dt>{t('pages.farmerLots.colDate')}</dt>
                  <dd>{formatDate(lot.sale_date, language) ?? t('pages.farmerLots.unavailable')}</dd>
                </div>
                <div className="lot-detail-field">
                  <dt>{t('pages.farmerLots.colBuyer')}</dt>
                  <dd>{resolveBuyerDisplayName(lot, buyerNameMap) ?? t('pages.farmerLots.unavailable')}</dd>
                </div>
                <div className="lot-detail-field">
                  <dt>{t('pages.farmerLots.detail.locationLabel')}</dt>
                  <dd>
                    {lot.upazila && lot.district
                      ? `${lot.upazila}, ${lot.district}`
                      : lot.upazila || lot.district || t('pages.farmerLots.unavailable')}
                  </dd>
                </div>
                <div className="lot-detail-field">
                  <dt>{t('pages.farmerLots.detail.createdAtLabel')}</dt>
                  <dd>
                    {formatTimestamp(lot.created_at, language) ?? t('pages.farmerLots.unavailable')}
                  </dd>
                </div>
              </dl>

              <div className="lot-dispute-bar">
                <div className="lot-dispute-info">
                  <strong>{t('pages.farmerLots.dispute.sectionTitle')}</strong>
                  <p>
                    {canDispute ? (
                      t('pages.farmerLots.dispute.eligibleHint')
                    ) : (
                      <span className="lot-dispute-ineligible">
                        <Info size={15} aria-hidden="true" />
                        <span>
                          {lot.status === 'disputed'
                            ? t('pages.farmerLots.dispute.alreadyDisputedNote')
                            : t('pages.farmerLots.dispute.ineligibleNote')}
                        </span>
                      </span>
                    )}
                  </p>
                </div>
                {canDispute ? (
                  <button
                    ref={disputeButtonRef}
                    type="button"
                    className="button button-outline touch-target"
                    onClick={handleOpenDisputeModal}
                  >
                    <AlertTriangle size={16} aria-hidden="true" />{' '}
                    {t('pages.farmerLots.dispute.actionButton')}
                  </button>
                ) : null}
              </div>
            </section>

            {lot.status === 'confirmed' && <Link className="button button-outline" to={`/transactions/${lot.id}/passport`}>
              {t('build.passport')}
            </Link>}
            <LotTimeline
              events={historyQuery.data?.events ?? []}
              isLoading={historyQuery.isPending}
              isError={historyQuery.isError}
              onRetry={() => void historyQuery.refetch()}
              farmerId={lot.farmer_id}
              buyerId={lot.buyer_id}
            />

            <DisputeModal
              isOpen={isDisputeOpen}
              reason={disputeReason}
              onReasonChange={handleReasonChange}
              validationError={validationError}
              submitError={submitError}
              isSubmitting={disputeMutation.isPending}
              onClose={() => setIsDisputeOpen(false)}
              onSubmit={() => void handleDisputeSubmit()}
              triggerRef={disputeButtonRef}
            />
          </>
        ) : null}
      </main>
    </AppShell>
  )
}

export default LotDetail
