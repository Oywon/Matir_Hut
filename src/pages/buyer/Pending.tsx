import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { AlertCircle, Check, ClipboardCheck, PackageCheck, RefreshCw, ShieldAlert, Wheat, X } from 'lucide-react'
import { ApiError } from '../../api/client'
import type { Transaction } from '../../api/types'
import { useConfirmLotMutation, useRejectLotMutation, useTransactionsQuery } from '../../api/useApi'
import { useAuth } from '../../app/useAuth'
import { formatCurrency, formatDate, formatNumericDisplay } from '../../i18n/format'
import { AppShell } from '../../layout/AppShell'
import { LotStatusBadge } from '../farmer/LotStatusBadge'
import { MAX_DISPUTE_REASON_LENGTH } from '../farmer/lotStatus'
import { RejectLotModal } from './RejectLotModal'

export function Pending() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const transactionsQuery = useTransactionsQuery(Boolean(user))
  const confirmMutation = useConfirmLotMutation()
  const rejectMutation = useRejectLotMutation()

  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const [confirmingLotId, setConfirmingLotId] = useState<string | null>(null)

  const [rejectTargetLot, setRejectTargetLot] = useState<Transaction | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [rejectValidationError, setRejectValidationError] = useState('')
  const [rejectSubmitError, setRejectSubmitError] = useState('')

  const actionLockRef = useRef(false)
  const rejectTriggerRef = useRef<HTMLButtonElement | null>(null)

  const language = i18n.language || 'bn'

  const buyerId = user?.id
  const pendingLots = useMemo(() => {
    const items = transactionsQuery.data ?? []
    return items.filter(
      (item) =>
        item.status === 'pending' &&
        Boolean(buyerId && item.buyer_id === buyerId),
    )
  }, [transactionsQuery.data, buyerId])

  const loadApiError = transactionsQuery.error instanceof ApiError ? transactionsQuery.error : null
  const isLoadUnauthorized = loadApiError?.status === 401 || loadApiError?.status === 403
  const isBusy = Boolean(confirmingLotId) || confirmMutation.isPending || rejectMutation.isPending

  async function handleConfirmLot(lotId: string) {
    if (actionLockRef.current || isBusy) {
      return
    }

    setNotice('')
    setActionError('')
    setConfirmingLotId(lotId)
    actionLockRef.current = true

    try {
      const updated = await confirmMutation.mutateAsync(lotId)
      if (!updated || updated.status !== 'confirmed') {
        setActionError(t('pages.buyerPending.confirmError'))
        return
      }
      setNotice(t('pages.buyerPending.confirmSuccess'))
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 409) {
          setActionError(t('pages.buyerPending.conflictError'))
          void transactionsQuery.refetch()
        } else if (error.status === 401 || error.status === 403) {
          setActionError(t('pages.buyerPending.unauthorizedActionError'))
        } else if (error.isNetworkError) {
          setActionError(t('pages.buyerPending.networkError'))
        } else {
          setActionError(t('pages.buyerPending.confirmError'))
        }
      } else {
        setActionError(t('pages.buyerPending.confirmError'))
      }
    } finally {
      setConfirmingLotId(null)
      actionLockRef.current = false
    }
  }

  function handleOpenRejectModal(lot: Transaction, buttonElement: HTMLButtonElement) {
    if (actionLockRef.current || isBusy) {
      return
    }
    rejectTriggerRef.current = buttonElement
    setRejectTargetLot(lot)
    setRejectReason('')
    setRejectValidationError('')
    setRejectSubmitError('')
    setActionError('')
  }

  function handleReasonChange(value: string) {
    setRejectReason(value)
    if (rejectValidationError && value.trim()) {
      setRejectValidationError('')
    }
  }

  async function handleRejectSubmit() {
    if (!rejectTargetLot || actionLockRef.current || rejectMutation.isPending || confirmMutation.isPending) {
      return
    }

    const trimmedReason = rejectReason.trim()
    if (!trimmedReason) {
      setRejectValidationError(t('pages.buyerPending.rejectReasonRequired'))
      return
    }
    if (trimmedReason.length > MAX_DISPUTE_REASON_LENGTH) {
      setRejectValidationError(
        t('pages.buyerPending.rejectReasonTooLong', {
          max: formatNumericDisplay(MAX_DISPUTE_REASON_LENGTH, language),
        }),
      )
      return
    }

    setRejectValidationError('')
    setRejectSubmitError('')
    setNotice('')
    actionLockRef.current = true

    try {
      const updated = await rejectMutation.mutateAsync({
        transactionId: rejectTargetLot.id,
        reason: trimmedReason,
      })
      if (!updated || typeof updated.status !== 'string') {
        setRejectSubmitError(t('pages.buyerPending.rejectServerError'))
        return
      }
      setRejectTargetLot(null)
      setRejectReason('')
      setNotice(t('pages.buyerPending.rejectSuccess'))
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 409) {
          setRejectSubmitError(t('pages.buyerPending.conflictError'))
          void transactionsQuery.refetch()
        } else if (error.status === 401 || error.status === 403) {
          setRejectSubmitError(t('pages.buyerPending.unauthorizedActionError'))
        } else if (error.status === 400 || error.status === 422) {
          setRejectSubmitError(t('pages.buyerPending.rejectValidationError'))
        } else if (error.isNetworkError) {
          setRejectSubmitError(t('pages.buyerPending.networkError'))
        } else {
          setRejectSubmitError(t('pages.buyerPending.rejectServerError'))
        }
      } else {
        setRejectSubmitError(t('pages.buyerPending.rejectServerError'))
      }
    } finally {
      actionLockRef.current = false
    }
  }

  return (
    <AppShell>
      <main className="container market-main buyer-pending-page">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.buyerPending.eyebrow')}</span>
            <h1>{t('pages.buyerPending.title')}</h1>
            <p>{t('pages.buyerPending.subtitle')}</p>
          </div>
          <button
            type="button"
            className="button button-outline touch-target"
            onClick={() => void transactionsQuery.refetch()}
            disabled={transactionsQuery.isFetching || isBusy}
          >
            <RefreshCw size={16} aria-hidden="true" /> {t('pages.buyerPending.refreshList')}
          </button>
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

        {actionError ? (
          <div className="content-card state-card-vertical error-state" role="alert">
            <div className="state-header">
              <AlertCircle size={20} aria-hidden="true" />
              <span>{actionError}</span>
            </div>
            <div className="fair-price-actions">
              <button
                type="button"
                className="button button-outline touch-target"
                onClick={() => {
                  setActionError('')
                  void transactionsQuery.refetch()
                }}
              >
                <RefreshCw size={15} aria-hidden="true" /> {t('pages.buyerPending.refreshList')}
              </button>
              <button
                type="button"
                className="button button-quiet touch-target"
                onClick={() => setActionError('')}
              >
                {t('common.dismiss')}
              </button>
            </div>
          </div>
        ) : null}

        {transactionsQuery.isPending ? (
          <section className="content-card fair-price-skeleton" aria-busy="true" role="status">
            <p className="fair-price-loading-label">{t('pages.buyerPending.loading')}</p>
            <div className="skeleton-line skeleton-title" />
            <div className="skeleton-line skeleton-body" />
            <div className="skeleton-line skeleton-body" />
          </section>
        ) : transactionsQuery.isError ? (
          <section className="content-card state-card-vertical error-state" role="alert">
            <div className="state-header">
              {isLoadUnauthorized ? (
                <ShieldAlert size={22} aria-hidden="true" />
              ) : (
                <AlertCircle size={22} aria-hidden="true" />
              )}
              <h2>
                {isLoadUnauthorized ? t('pages.farmerLots.detail.unauthorizedTitle') : t('common.errorTitle')}
              </h2>
            </div>
            <p className="state-description">
              {isLoadUnauthorized
                ? t('pages.buyerPending.unauthorizedLoadError')
                : t('pages.buyerPending.errorMessage')}
            </p>
            <div className="fair-price-actions">
              <button
                type="button"
                className="button button-primary touch-target"
                onClick={() => void transactionsQuery.refetch()}
              >
                <RefreshCw size={16} aria-hidden="true" /> {t('pages.farmerPrice.retry')}
              </button>
            </div>
          </section>
        ) : pendingLots.length === 0 ? (
          <section className="content-card state-card-vertical" role="status">
            <div className="state-header">
              <ClipboardCheck size={22} aria-hidden="true" />
              <h2>{t('pages.buyerPending.emptyTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.buyerPending.emptyBody')}</p>
            <div className="fair-price-actions">
              <button
                type="button"
                className="button button-outline touch-target"
                onClick={() => void transactionsQuery.refetch()}
              >
                <RefreshCw size={16} aria-hidden="true" /> {t('pages.buyerPending.refreshList')}
              </button>
              <Link to="/buyer/lots" className="button button-primary touch-target">
                <PackageCheck size={16} aria-hidden="true" /> {t('pages.buyerPending.viewVerifiedLots')}
              </Link>
            </div>
          </section>
        ) : (
          <section className="content-card buyer-pending-list-card" aria-label={t('pages.buyerPending.title')}>
            <p className="lots-count-summary">
              {t('pages.buyerPending.countSummary', {
                count: formatNumericDisplay(pendingLots.length, language),
              })}
            </p>

            <ul className="pending-lots-list">
              {pendingLots.map((item) => {
                const isThisConfirming = confirmingLotId === item.id
                const isThisRejecting = Boolean(
                  rejectMutation.isPending && rejectTargetLot?.id === item.id,
                )
                const cropDisplay =
                  item.crop === 'onion' ? t('pages.farmerPrice.cropOnion') : item.crop
                const farmerDisplay =
                  typeof item.farmer_name === 'string' && item.farmer_name.trim()
                    ? item.farmer_name.trim()
                    : t('pages.buyerPending.farmerUnavailable')
                const saleDateDisplay =
                  formatDate(item.sale_date, language) ?? t('pages.farmerLots.unavailable')

                return (
                  <li key={item.id} className="pending-lot-card">
                    <div className="pending-lot-header">
                      <div className="pending-lot-title">
                        <span className="crop-icon" aria-hidden="true">
                          <Wheat size={19} />
                        </span>
                        <div>
                          <strong>{cropDisplay}</strong>
                          <small className="pending-lot-id">
                            {t('pages.buyerPending.lotIdLabel')}: <code>{item.id}</code>
                          </small>
                        </div>
                      </div>
                      <LotStatusBadge status={item.status} />
                    </div>

                    <dl className="pending-lot-grid">
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerPending.farmerLabel')}</dt>
                        <dd>{farmerDisplay}</dd>
                      </div>
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerPending.quantityLabel')}</dt>
                        <dd>
                          {formatNumericDisplay(item.quantity_kg, language)}{' '}
                          {t('pages.farmerPrice.perKg')}
                        </dd>
                      </div>
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerPending.priceLabel')}</dt>
                        <dd>
                          {formatCurrency(item.price_per_kg, language) ??
                            `৳ ${formatNumericDisplay(item.price_per_kg, language)}`}
                        </dd>
                      </div>
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerPending.saleDateLabel')}</dt>
                        <dd>{saleDateDisplay}</dd>
                      </div>
                    </dl>

                    <div className="pending-lot-actions">
                      <button
                        type="button"
                        className="button button-outline touch-target"
                        disabled={isBusy || isThisConfirming || isThisRejecting}
                        onClick={(event) => handleOpenRejectModal(item, event.currentTarget)}
                      >
                        {t('pages.buyerPending.rejectButton')}
                      </button>
                      <button
                        type="button"
                        className="button button-primary touch-target"
                        disabled={isBusy || isThisConfirming || isThisRejecting}
                        aria-busy={isThisConfirming}
                        onClick={() => void handleConfirmLot(item.id)}
                      >
                        <Check size={16} aria-hidden="true" />{' '}
                        {isThisConfirming
                          ? t('pages.buyerPending.confirmingButton')
                          : t('pages.buyerPending.confirmButton')}
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        <RejectLotModal
          isOpen={Boolean(rejectTargetLot)}
          lotId={rejectTargetLot?.id ?? ''}
          reason={rejectReason}
          onReasonChange={handleReasonChange}
          validationError={rejectValidationError}
          submitError={rejectSubmitError}
          isSubmitting={rejectMutation.isPending}
          onClose={() => {
            if (!rejectMutation.isPending) {
              setRejectTargetLot(null)
            }
          }}
          onSubmit={() => void handleRejectSubmit()}
          triggerRef={rejectTriggerRef}
        />
      </main>
    </AppShell>
  )
}

export default Pending
