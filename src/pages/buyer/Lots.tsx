import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Info,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  Truck,
} from 'lucide-react'
import { ApiError } from '../../api/client'
import type { Transaction } from '../../api/types'
import { useLotsQuery, useTransactionsQuery } from '../../api/useApi'
import { useAuth } from '../../app/useAuth'
import { formatDate, formatNumericDisplay, formatTimestamp } from '../../i18n/format'
import { AppShell } from '../../layout/AppShell'
import {
  deriveBuyerLotLifecycle,
  resolveCropLabel,
  resolvePurposeLabel,
  type BuyerLotReleaseStatus,
} from './buyerLotUtils'

const RELEASE_BADGE_CLASSES: Record<BuyerLotReleaseStatus, string> = {
  declaration_required: 'status-pending',
  ready_for_release: 'status-confirmed',
  partially_released: 'status-released',
  fully_released: 'status-disputed',
  unknown: 'status-unknown',
}

function ReleaseStatusIcon({ status }: { status: BuyerLotReleaseStatus }) {
  if (status === 'ready_for_release') {
    return <CheckCircle2 size={14} aria-hidden="true" />
  }
  if (status === 'partially_released') {
    return <Truck size={14} aria-hidden="true" />
  }
  if (status === 'fully_released') {
    return <PackageCheck size={14} aria-hidden="true" />
  }
  return <Clock size={14} aria-hidden="true" />
}

export function Lots() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const lotsQuery = useLotsQuery(Boolean(user))
  const transactionsQuery = useTransactionsQuery(Boolean(user))

  const language = i18n.language || 'bn'
  const buyerId = user?.id

  const visibleLots = useMemo(() => {
    const items = Array.isArray(lotsQuery.data) ? lotsQuery.data : []
    return items.filter((lot) => !lot.buyer_id || (buyerId && lot.buyer_id === buyerId))
  }, [lotsQuery.data, buyerId])

  const transactionById = useMemo(() => {
    const map = new Map<string, Transaction>()
    const txns = Array.isArray(transactionsQuery.data) ? transactionsQuery.data : []
    for (const txn of txns) {
      map.set(txn.id, txn)
    }
    return map
  }, [transactionsQuery.data])

  const loadApiError = lotsQuery.error instanceof ApiError ? lotsQuery.error : null
  const isUnauthorized = loadApiError?.status === 401 || loadApiError?.status === 403

  function handleRefresh() {
    void lotsQuery.refetch()
    void transactionsQuery.refetch()
  }

  return (
    <AppShell>
      <main className="container market-main buyer-lots-page">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.buyerLots.eyebrow')}</span>
            <h1>{t('pages.buyerLots.title')}</h1>
            <p>{t('pages.buyerLots.subtitle')}</p>
          </div>
          <div className="buyer-lots-header-actions">
            <Link to="/buyer/pending" className="button button-outline touch-target">
              {t('pages.buyerLots.goToPending')} <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <button
              type="button"
              className="button button-outline touch-target"
              onClick={handleRefresh}
              disabled={lotsQuery.isFetching}
            >
              <RefreshCw size={16} aria-hidden="true" /> {t('pages.buyerLots.refreshList')}
            </button>
          </div>
        </div>

        {lotsQuery.isPending ? (
          <section className="content-card fair-price-skeleton" aria-busy="true" role="status">
            <p className="fair-price-loading-label">{t('pages.buyerLots.loading')}</p>
            <div className="skeleton-line skeleton-title" />
            <div className="skeleton-line skeleton-body" />
            <div className="skeleton-line skeleton-body" />
          </section>
        ) : isUnauthorized ? (
          <section className="content-card state-card-vertical error-state" role="alert">
            <div className="state-header">
              <ShieldAlert size={22} aria-hidden="true" />
              <h2>{t('pages.buyerLots.unauthorizedTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.buyerLots.unauthorizedBody')}</p>
            <div className="fair-price-actions">
              <Link to="/" className="button button-outline touch-target">
                {t('common.backHome')}
              </Link>
            </div>
          </section>
        ) : lotsQuery.isError ? (
          <section className="content-card state-card-vertical error-state" role="alert">
            <div className="state-header">
              <AlertCircle size={22} aria-hidden="true" />
              <h2>{t('common.errorTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.buyerLots.errorMessage')}</p>
            <div className="fair-price-actions">
              <button
                type="button"
                className="button button-primary touch-target"
                onClick={handleRefresh}
              >
                <RefreshCw size={16} aria-hidden="true" /> {t('pages.farmerPrice.retry')}
              </button>
            </div>
          </section>
        ) : visibleLots.length === 0 ? (
          <section className="content-card state-card-vertical" role="status">
            <div className="state-header">
              <PackageCheck size={22} aria-hidden="true" />
              <h2>{t('pages.buyerLots.emptyTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.buyerLots.emptyBody')}</p>
            <div className="fair-price-actions">
              <Link to="/buyer/pending" className="button button-primary touch-target">
                {t('pages.buyerLots.goToPending')} <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </section>
        ) : (
          <section className="content-card buyer-lots-list-card">
            <p className="lots-count-summary">
              {t('pages.buyerLots.countSummary', {
                count: formatNumericDisplay(visibleLots.length, language),
              })}
            </p>

            <ul className="buyer-lots-grid">
              {visibleLots.map((lot) => {
                const lifecycle = deriveBuyerLotLifecycle(lot)
                const linkedTxn = transactionById.get(lot.transaction_id)
                const farmerDisplayName =
                  typeof linkedTxn?.farmer_name === 'string' && linkedTxn.farmer_name.trim()
                    ? linkedTxn.farmer_name.trim()
                    : t('pages.buyerLots.unavailable')
                const saleDateDisplay =
                  formatDate(linkedTxn?.sale_date, language) ?? t('pages.buyerLots.unavailable')
                const createdAtDisplay =
                  formatTimestamp(lot.created_at, language) ?? t('pages.buyerLots.unavailable')
                const expectedReleaseDisplay =
                  formatDate(lot.expected_release_date, language) ?? t('pages.buyerLots.unavailable')

                const originalDisplay =
                  lifecycle.originalMilliKg !== null
                    ? `${formatNumericDisplay(lot.original_quantity_kg, language)} ${t('pages.buyerLots.unitKg')}`
                    : t('pages.buyerLots.unavailable')
                const remainingDisplay =
                  lifecycle.availableMilliKg !== null
                    ? `${formatNumericDisplay(lot.remaining_quantity_kg, language)} ${t('pages.buyerLots.unitKg')}`
                    : t('pages.buyerLots.unavailable')

                const declarationBadgeClass = lifecycle.isDeclared
                  ? 'status-confirmed'
                  : 'status-pending'

                return (
                  <li key={lot.id} className="buyer-lot-card">
                    <div className="pending-lot-header">
                      <div className="pending-lot-title">
                        <span className="crop-icon">
                          <PackageCheck size={18} aria-hidden="true" />
                        </span>
                        <div>
                          <strong>{resolveCropLabel(lot.crop, t)}</strong>
                          <small className="pending-lot-id">{lot.id}</small>
                        </div>
                      </div>

                      <div className="buyer-lot-badges">
                        <span className={`pill lot-status-badge ${declarationBadgeClass}`}>
                          <ClipboardCheck size={13} aria-hidden="true" />
                          {t(`pages.buyerLots.declarationStatuses.${lifecycle.declarationStatus}`)}
                        </span>
                        <span
                          className={`pill lot-status-badge ${RELEASE_BADGE_CLASSES[lifecycle.releaseStatus]}`}
                        >
                          <ReleaseStatusIcon status={lifecycle.releaseStatus} />
                          {t(`pages.buyerLots.releaseStatuses.${lifecycle.releaseStatus}`)}
                        </span>
                      </div>
                    </div>

                    <dl className="pending-lot-grid">
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerLots.lotIdLabel')}</dt>
                        <dd>{lot.id}</dd>
                      </div>
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerLots.farmerLabel')}</dt>
                        <dd>{farmerDisplayName}</dd>
                      </div>
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerLots.originalQuantityLabel')}</dt>
                        <dd>{originalDisplay}</dd>
                      </div>
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerLots.remainingQuantityLabel')}</dt>
                        <dd>{remainingDisplay}</dd>
                      </div>
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerLots.declarationStatusLabel')}</dt>
                        <dd>
                          {t(`pages.buyerLots.declarationStatuses.${lifecycle.declarationStatus}`)}
                          {lifecycle.isDeclared && lot.purpose
                            ? ` (${resolvePurposeLabel(lot.purpose, t)})`
                            : ''}
                        </dd>
                      </div>
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerLots.releaseStatusLabel')}</dt>
                        <dd>{t(`pages.buyerLots.releaseStatuses.${lifecycle.releaseStatus}`)}</dd>
                      </div>
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerLots.storageLocationLabel')}</dt>
                        <dd>{lot.storage_location || t('pages.buyerLots.unavailable')}</dd>
                      </div>
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerLots.saleDateLabel')}</dt>
                        <dd>{saleDateDisplay}</dd>
                      </div>
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerLots.expectedReleaseDateLabel')}</dt>
                        <dd>{expectedReleaseDisplay}</dd>
                      </div>
                      <div className="lot-detail-field">
                        <dt>{t('pages.buyerLots.createdAtLabel')}</dt>
                        <dd>{createdAtDisplay}</dd>
                      </div>
                    </dl>

                    {!lifecycle.isValidRouteId ? (
                      <p className="buyer-lot-note" role="note">
                        <Info size={15} aria-hidden="true" />
                        <span>{t('pages.buyerLots.invalidLotNote')}</span>
                      </p>
                    ) : (
                      <div className="buyer-lot-footer">
                        <Link to={`/lots/${lot.id}/passport`} className="button button-outline touch-target">
                          {t('build.passport')}
                        </Link>
                        {lifecycle.canDeclare || lifecycle.canRelease ? (
                          <div className="pending-lot-actions">
                            {lifecycle.canDeclare ? (
                              <Link
                                to={`/buyer/lots/${lot.id}/declare-stock`}
                                className="button button-primary touch-target"
                              >
                                {t('pages.buyerLots.declareStockAction')}{' '}
                                <ArrowRight size={15} aria-hidden="true" />
                              </Link>
                            ) : null}

                            {lifecycle.canRelease ? (
                              <Link
                                to={`/buyer/lots/${lot.id}/release`}
                                className="button button-primary touch-target"
                              >
                                {t('pages.buyerLots.recordReleaseAction')}{' '}
                                <ArrowRight size={15} aria-hidden="true" />
                              </Link>
                            ) : null}
                          </div>
                        ) : null}
                        <p className="buyer-lot-details-note">
                          {t('pages.buyerLots.detailsUnavailableNote')}
                        </p>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </main>
    </AppShell>
  )
}
