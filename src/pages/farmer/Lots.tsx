import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'
import { AlertCircle, Check, ClipboardList, Plus, RefreshCw, X } from 'lucide-react'
import { useBuyersQuery, useTransactionsQuery } from '../../api/useApi'
import { useAuth } from '../../app/useAuth'
import { formatCurrency, formatDate, formatNumericDisplay } from '../../i18n/format'
import { AppShell } from '../../layout/AppShell'
import { LotStatusBadge } from './LotStatusBadge'
import { formatShortLotId, resolveBuyerDisplayName } from './lotStatus'

export function Lots() {
  const { t, i18n } = useTranslation()
  const location = useLocation()
  const { user } = useAuth()

  const initialNotice = (location.state as { saleCreatedNotice?: string } | null)?.saleCreatedNotice ?? ''
  const [notice, setNotice] = useState(initialNotice)

  const lotsQuery = useTransactionsQuery(Boolean(user))
  const buyersQuery = useBuyersQuery(Boolean(user))

  const buyerNameMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const buyer of buyersQuery.data ?? []) {
      map.set(buyer.id, buyer.name)
    }
    return map
  }, [buyersQuery.data])

  const language = i18n.language || 'bn'
  const lots = lotsQuery.data ?? []

  return (
    <AppShell>
      <main className="container market-main lots-page">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.farmerLots.eyebrow')}</span>
            <h1>{t('pages.farmerLots.title')}</h1>
            <p>{t('pages.farmerLots.subtitle')}</p>
          </div>
          <Link to="/farmer/sale" className="button button-primary touch-target">
            <Plus size={16} aria-hidden="true" /> {t('pages.farmerLots.recordNewSale')}
          </Link>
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

        {lotsQuery.isPending ? (
          <section className="content-card fair-price-skeleton" aria-busy="true" role="status">
            <p className="fair-price-loading-label">{t('pages.farmerLots.loading')}</p>
            <div className="skeleton-line skeleton-title" />
            <div className="skeleton-line skeleton-body" />
            <div className="skeleton-line skeleton-body" />
          </section>
        ) : lotsQuery.isError ? (
          <section className="content-card state-card-vertical error-state" role="alert">
            <div className="state-header">
              <AlertCircle size={22} aria-hidden="true" />
              <h2>{t('common.errorTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.farmerLots.errorMessage')}</p>
            <div className="fair-price-actions">
              <button
                type="button"
                className="button button-primary touch-target"
                onClick={() => void lotsQuery.refetch()}
              >
                <RefreshCw size={16} aria-hidden="true" /> {t('pages.farmerPrice.retry')}
              </button>
            </div>
          </section>
        ) : lots.length === 0 ? (
          <section className="content-card state-card-vertical" role="status">
            <div className="state-header">
              <ClipboardList size={22} aria-hidden="true" />
              <h2>{t('pages.farmerLots.emptyTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.farmerLots.emptyBody')}</p>
            <div className="fair-price-actions">
              <Link to="/farmer/sale" className="button button-primary touch-target">
                <Plus size={16} aria-hidden="true" /> {t('pages.farmerLots.recordNewSale')}
              </Link>
              <Link to="/farmer/price" className="button button-outline touch-target">
                {t('nav.farmerPrice')}
              </Link>
            </div>
          </section>
        ) : (
          <section className="content-card lots-list-card" aria-label={t('pages.farmerLots.title')}>
            <p className="lots-count-summary">
              {t('pages.farmerLots.countSummary', { count: formatNumericDisplay(lots.length, language) })}
            </p>

            {/* Desktop table */}
            <div className="table-scroll lots-table-desktop">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('pages.farmerLots.colLotId')}</th>
                    <th scope="col">{t('pages.farmerLots.colCrop')}</th>
                    <th scope="col">{t('pages.farmerLots.colQuantity')}</th>
                    <th scope="col">{t('pages.farmerLots.colPrice')}</th>
                    <th scope="col">{t('pages.farmerLots.colDate')}</th>
                    <th scope="col">{t('pages.farmerLots.colBuyer')}</th>
                    <th scope="col">{t('pages.farmerLots.colStatus')}</th>
                    <th scope="col">{t('pages.farmerLots.colAction')}</th>
                  </tr>
                </thead>
                <tbody>
                  {lots.map((item) => {
                    const buyerName = resolveBuyerDisplayName(item, buyerNameMap)
                    const formattedDate = formatDate(item.sale_date, language)
                    const detailHref = `/farmer/lots/${encodeURIComponent(item.id)}`

                    return (
                      <tr key={item.id}>
                        <td title={item.id}>
                          <code>{formatShortLotId(item.id)}</code>
                        </td>
                        <td>
                          <strong>
                            {item.crop === 'onion' ? t('pages.farmerPrice.cropOnion') : item.crop}
                          </strong>
                        </td>
                        <td>
                          {formatNumericDisplay(item.quantity_kg, language)} {t('pages.farmerPrice.perKg')}
                        </td>
                        <td>{formatCurrency(item.price_per_kg, language) ?? `৳ ${formatNumericDisplay(item.price_per_kg, language)}`}</td>
                        <td>{formattedDate ?? t('pages.farmerLots.unavailable')}</td>
                        <td>{buyerName ?? t('pages.farmerLots.unavailable')}</td>
                        <td>
                          <LotStatusBadge status={item.status} />
                        </td>
                        <td>
                          <Link
                            to={detailHref}
                            className="button button-outline button-small touch-target"
                          >
                            {t('pages.farmerLots.viewDetails')}
                          </Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="lots-cards-mobile" aria-label={t('pages.farmerLots.title')}>
              {lots.map((item) => {
                const buyerName = resolveBuyerDisplayName(item, buyerNameMap)
                const formattedDate = formatDate(item.sale_date, language)
                const detailHref = `/farmer/lots/${encodeURIComponent(item.id)}`

                return (
                  <li key={item.id}>
                    <Link to={detailHref} className="lot-mobile-card">
                      <div className="lot-mobile-top">
                        <div>
                          <strong>
                            {item.crop === 'onion' ? t('pages.farmerPrice.cropOnion') : item.crop}
                          </strong>
                          <small className="lot-mobile-id">{formatShortLotId(item.id)}</small>
                        </div>
                        <LotStatusBadge status={item.status} />
                      </div>
                      <dl className="lot-mobile-meta">
                        <div>
                          <dt>{t('pages.farmerLots.colQuantity')}</dt>
                          <dd>
                            {formatNumericDisplay(item.quantity_kg, language)}{' '}
                            {t('pages.farmerPrice.perKg')}
                          </dd>
                        </div>
                        <div>
                          <dt>{t('pages.farmerLots.colPrice')}</dt>
                          <dd>{formatCurrency(item.price_per_kg, language) ?? `৳ ${formatNumericDisplay(item.price_per_kg, language)}`}</dd>
                        </div>
                        <div>
                          <dt>{t('pages.farmerLots.colDate')}</dt>
                          <dd>{formattedDate ?? t('pages.farmerLots.unavailable')}</dd>
                        </div>
                        <div>
                          <dt>{t('pages.farmerLots.colBuyer')}</dt>
                          <dd>{buyerName ?? t('pages.farmerLots.unavailable')}</dd>
                        </div>
                      </dl>
                      <span className="lot-mobile-cta">{t('pages.farmerLots.viewDetails')} →</span>
                    </Link>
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

export default Lots
