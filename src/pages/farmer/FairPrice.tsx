import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertCircle, CalendarClock, CircleHelp, MapPin, RefreshCw, ShieldAlert, Wheat } from 'lucide-react'
import { ApiError } from '../../api/client'
import type { FairPriceBreakdownItem, PriceRange } from '../../api/types'
import { useFairPriceQuery } from '../../api/useApi'
import { useAuth } from '../../app/useAuth'
import { formatCurrency, formatNumericDisplay, formatTimestamp, getTodayLocalDate } from '../../i18n/format'
import { AppShell } from '../../layout/AppShell'
import { PriceProof } from '../marketIntelligence/PriceProof'

interface FairPriceProps {
  crop?: string
}

function getBreakdownItems(data: PriceRange): FairPriceBreakdownItem[] {
  if (Array.isArray(data.breakdown)) {
    return data.breakdown
  }
  if (Array.isArray(data.market_observations)) {
    return data.market_observations.map((item) => ({
      name: item.market,
      value: item.price_per_kg,
      source_label: item.source,
    }))
  }
  return []
}

function getSimulatedStatus(data: PriceRange): boolean {
  if (typeof data.is_simulated === 'boolean') {
    return data.is_simulated
  }
  return data.simulated === true
}

export function FairPrice({ crop: cropProp }: FairPriceProps) {
  const { t, i18n } = useTranslation()
  const { user, isLoading: authLoading } = useAuth()
  const [searchParams] = useSearchParams()

  const selectedCrop = cropProp ?? searchParams.get('crop') ?? 'onion'
  const farmerUpazila = user?.upazila?.trim() ?? ''
  const farmerDistrict = user?.district?.trim() || undefined
  const todayLocalDate = useMemo(() => getTodayLocalDate(), [])

  const hasFarmerLocation = Boolean(user && farmerUpazila)
  const priceQuery = useFairPriceQuery(
    {
      district: farmerDistrict,
      upazila: farmerUpazila,
      crop: selectedCrop,
    },
    {
      enabled: !authLoading && hasFarmerLocation,
      dateKey: todayLocalDate,
    },
  )

  const language = i18n.language || 'bn'
  const isNotFound = priceQuery.error instanceof ApiError && priceQuery.error.status === 404
  const priceData = priceQuery.data
  const hasPriceValues = Boolean(
    priceData &&
      priceData.minimum !== undefined &&
      priceData.minimum !== null &&
      String(priceData.minimum).trim() !== '' &&
      priceData.maximum !== undefined &&
      priceData.maximum !== null &&
      String(priceData.maximum).trim() !== '',
  )

  const inputKeys = ['cost_per_kg', 'margin', 'band', 'cost_weight', 'market_weight', 'local_market_median'] as const
  const priceInputs = priceData?.inputs
  const breakdownItems = priceInputs
    ? inputKeys.flatMap((key) => {
        const input = priceInputs[key]
        if (!input || input.value === null) return []
        const price = key === 'cost_per_kg' || key === 'local_market_median'
        const amount = price ? formatCurrency(input.value, language)
          : new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 2 }).format(Number(input.value))
        return [{
          name: t(`pages.farmerPrice.formulaInputs.${key}`),
          value: input.value,
          source_label: input.sources?.join(', ') || input.source,
          amount,
        }]
      })
    : (priceData ? getBreakdownItems(priceData) : []).map((item) => ({ ...item, amount: null }))
  const isSimulated = priceData ? getSimulatedStatus(priceData) : false
  const formattedUpdatedAt = priceData ? formatTimestamp(priceData.updated_at, language) : null
  const displayCrop =
    priceData?.crop === 'onion' || (!priceData && selectedCrop === 'onion')
      ? t('pages.farmerPrice.cropOnion')
      : priceData?.crop || selectedCrop || t('pages.farmerPrice.unavailable')
  const displayUpazila =
    priceData?.upazila?.trim() || farmerUpazila || t('pages.farmerPrice.unavailable')
  const displaySource = priceData?.source_label?.trim() || t('pages.farmerPrice.unavailable')

  return (
    <AppShell>
      <main className="container market-main fair-price-page">
        <header className="fair-price-header">
          <span className="eyebrow plain">{t('pages.farmerPrice.kicker')}</span>
          <h1>{t('pages.farmerPrice.title')}</h1>
          <p className="fair-price-subtitle">{t('pages.farmerPrice.subtitle')}</p>
        </header>

        {authLoading ? (
          <section className="content-card fair-price-skeleton" aria-busy="true" role="status">
            <p className="sr-only">{t('common.loading')}</p>
            <div className="skeleton-line skeleton-title" />
            <div className="skeleton-line skeleton-price" />
            <div className="skeleton-line skeleton-body" />
          </section>
        ) : !hasFarmerLocation ? (
          <section className="content-card state-card-vertical" role="status">
            <div className="state-header">
              <MapPin size={22} aria-hidden="true" />
              <h2>{t('pages.farmerPrice.missingProfileTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.farmerPrice.missingProfileBody')}</p>
            <div className="fair-price-actions">
              {!user ? (
                <Link className="button button-primary touch-target" to="/login">
                  {t('pages.farmerPrice.goToLogin')}
                </Link>
              ) : (
                <Link className="button button-primary touch-target" to="/onboarding">
                  {t('pages.farmerPrice.goToOnboarding')}
                </Link>
              )}
            </div>
          </section>
        ) : priceQuery.isPending ? (
          <section className="content-card fair-price-skeleton" aria-busy="true" role="status">
            <p className="fair-price-loading-label">{t('common.loading')}</p>
            <div className="skeleton-line skeleton-title" />
            <div className="skeleton-line skeleton-price" />
            <div className="skeleton-line skeleton-body" />
          </section>
        ) : isNotFound || (priceQuery.isSuccess && !hasPriceValues) ? (
          <section className="content-card state-card-vertical" role="status">
            <div className="state-header">
              <CircleHelp size={22} aria-hidden="true" />
              <h2>{t('pages.farmerPrice.emptyTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.farmerPrice.emptyDescription')}</p>
            <div className="fair-price-actions">
              <button
                type="button"
                className="button button-primary touch-target"
                onClick={() => void priceQuery.refetch()}
              >
                <RefreshCw size={16} aria-hidden="true" /> {t('pages.farmerPrice.retry')}
              </button>
              <Link className="button button-outline touch-target" to="/">
                {t('common.backHome')}
              </Link>
            </div>
          </section>
        ) : priceQuery.isError ? (
          <section className="content-card state-card-vertical error-state" role="alert">
            <div className="state-header">
              <AlertCircle size={22} aria-hidden="true" />
              <h2>{t('common.errorTitle')}</h2>
            </div>
            <p className="state-description">{t('pages.farmerPrice.errorMessage')}</p>
            <div className="fair-price-actions">
              <button
                type="button"
                className="button button-primary touch-target"
                onClick={() => void priceQuery.refetch()}
              >
                <RefreshCw size={16} aria-hidden="true" /> {t('pages.farmerPrice.retry')}
              </button>
            </div>
          </section>
        ) : priceData ? (
          <div className="fair-price-content">
            <section className="price-feature fair-price-hero" aria-label={t('pages.farmerPrice.rangeLabel')}>
              <div className="price-feature-top">
                <span className="metric-label">{t('pages.farmerPrice.rangeLabel')}</span>
                {isSimulated ? (
                  <span className="fair-simulated-badge" data-testid="simulated-badge">
                    <ShieldAlert size={14} aria-hidden="true" />
                    {t('pages.farmerPrice.simulatedTag')}
                  </span>
                ) : null}
              </div>

              <div className="fair-price-range-value" data-testid="fair-price-range">
                ৳ {formatNumericDisplay(priceData.minimum, language)} –{' '}
                {formatNumericDisplay(priceData.maximum, language)} / {t('pages.farmerPrice.perKg')}
              </div>

              <div className="fair-price-midpoint" data-testid="fair-price-midpoint">
                <span>{t('pages.farmerPrice.midpointLabel')}: </span>
                <strong>
                  {priceData.midpoint !== undefined &&
                  priceData.midpoint !== null &&
                  String(priceData.midpoint).trim() !== ''
                    ? `${formatCurrency(priceData.midpoint, language) ?? `৳ ${formatNumericDisplay(priceData.midpoint, language)}`} / ${t('pages.farmerPrice.perKg')}`
                    : t('pages.farmerPrice.unavailable')}
                </strong>
              </div>

              {priceInputs ? (
                <p className="price-method">
                  {t(priceInputs.local_market_median?.value != null
                    ? 'pages.farmerPrice.marketMethod' : 'pages.farmerPrice.costOnlyMethod')}
                </p>
              ) : priceData.methodology ? <p className="price-method">{priceData.methodology}</p> : null}
            </section>

            <section className="content-card fair-meta-grid" aria-label={t('pages.farmerPrice.locationLabel')}>
              <div className="fair-meta-item">
                <span className="fair-meta-label">
                  <Wheat size={15} aria-hidden="true" /> {t('pages.farmerPrice.cropLabel')}
                </span>
                <strong data-testid="fair-price-crop">{displayCrop}</strong>
              </div>
              <div className="fair-meta-item">
                <span className="fair-meta-label">
                  <MapPin size={15} aria-hidden="true" /> {t('pages.farmerPrice.locationLabel')}
                </span>
                <strong data-testid="fair-price-location">{displayUpazila}</strong>
              </div>
              <div className="fair-meta-item">
                <span className="fair-meta-label">{t('pages.farmerPrice.sourceLabel')}</span>
                <strong data-testid="fair-price-source">{displaySource}</strong>
              </div>
              <div className="fair-meta-item">
                <span className="fair-meta-label">
                  <CalendarClock size={15} aria-hidden="true" /> {t('pages.farmerPrice.lastUpdatedLabel')}
                </span>
                <strong data-testid="fair-price-updated">
                  {formattedUpdatedAt ?? t('pages.farmerPrice.unavailable')}
                </strong>
              </div>
            </section>

            <section className="content-card" aria-labelledby="breakdown-heading">
              <div className="card-title-row">
                <div>
                  <h2 id="breakdown-heading">{t('pages.farmerPrice.breakdownTitle')}</h2>
                  {priceData.production_cost_per_kg ? (
                    <p>
                      {t('pages.farmerPrice.inputValueLabel')}:{' '}
                      {formatCurrency(priceData.production_cost_per_kg, language) ??
                        `৳ ${formatNumericDisplay(priceData.production_cost_per_kg, language)}`}{' '}
                      / {t('pages.farmerPrice.perKg')}
                    </p>
                  ) : null}
                </div>
              </div>

              {breakdownItems.length > 0 ? (
                <ul className="fair-breakdown-list">
                  {breakdownItems.map((item, index) => (
                    <li className="fair-breakdown-row" key={`${item.name}-${index}`}>
                      <div className="fair-breakdown-info">
                        <strong>{item.name}</strong>
                        <small>
                          {t('pages.farmerPrice.sourceLabel')}:{' '}
                          {item.source_label?.trim() || t('pages.farmerPrice.unavailable')}
                        </small>
                      </div>
                      <span className="fair-breakdown-value">
                        {item.amount ?? formatCurrency(item.value, language) ??
                          `৳ ${formatNumericDisplay(item.value, language)}`}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty-note">{t('pages.farmerPrice.emptyBreakdown')}</p>
              )}
            </section>
          </div>
        ) : null}
        {priceData && <PriceProof key={priceData.upazila} price={priceData} />}
      </main>
    </AppShell>
  )
}

export default FairPrice
