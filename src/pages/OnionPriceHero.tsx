import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { OnionTrend } from '../api/types'
import { apiClient } from '../api/useApi'
import { demoMarketUrl } from '../demo/districts'

const DEMO_PRICES = [64, 63, 65, 63, 62, 63, 61, 61, 60, 59, 60, 58, 59, 58]

function demoOnionTrend(): OnionTrend {
  const todayInDhaka = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Dhaka' })
  const day = new Date(`${todayInDhaka}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() - (DEMO_PRICES.length - 1))
  const start = day.toISOString().slice(0, 10)
  const points = DEMO_PRICES.map((price) => {
    const date = day.toISOString().slice(0, 10)
    day.setUTCDate(day.getUTCDate() + 1)
    return { date, price_per_kg: String(price) }
  })
  return { start_date: start, end_date: todayInDhaka, price_level: null, simulated: true, points }
}

function OnionTrendChart({ trend }: { trend: OnionTrend }) {
  const { t, i18n } = useTranslation()
  const priceFormat = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 })
  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
  const points = trend.points.map((point) => ({
    date: Date.parse(point.date),
    price: Number(point.price_per_kg),
  }))
  const first = points.at(0)
  const latest = points.at(-1)
  if (!first || !latest) return null

  const min = Math.min(...points.map((point) => point.price))
  const max = Math.max(...points.map((point) => point.price))
  const start = Date.parse(trend.start_date)
  const duration = Date.parse(trend.end_date) - start
  const positions = points.map((point) => ({
    ...point,
    x: 5 + 250 * (point.date - start) / duration,
    y: min === max ? 36 : 60 - 48 * (point.price - min) / (max - min),
  }))
  const change = latest.price - first.price
  const deltaLabel = change > 0 ? 'increase' : change < 0 ? 'decrease' : 'unchanged'
  const summary = t('pages.home.onion.chartSummary', {
    first: priceFormat.format(first.price),
    latest: priceFormat.format(latest.price),
  })

  return (
    <>
      <p className="onion-price-value">
        ৳{priceFormat.format(latest.price)} <span>{t('pages.home.onion.perKg')}</span>
      </p>
      <p className="onion-price-change">
        {t(`pages.home.onion.${deltaLabel}`, { amount: priceFormat.format(Math.abs(change)) })}
      </p>
      <svg className="onion-price-chart" viewBox="0 0 260 72" preserveAspectRatio="none" role="img"
        aria-label={summary}>
        <path className="onion-chart-grid" d="M0 12H260 M0 36H260 M0 60H260"
          fill="none" vectorEffect="non-scaling-stroke" />
        <polyline points={positions.map(({ x, y }) => `${x},${y}`).join(' ')} fill="none"
          stroke="currentColor" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {positions.map(({ date, x, y }) => <circle key={date} cx={x} cy={y} r="2.5" fill="currentColor" />)}
      </svg>
      <div className="onion-chart-dates">
        <span>{dateFormat.format(first.date)}</span>
        <span>{dateFormat.format(latest.date)}</span>
      </div>
    </>
  )
}

export function OnionPriceHero() {
  const { t } = useTranslation()
  const trend = useQuery({
    queryKey: ['onion-price-trend'],
    queryFn: ({ signal }) => apiClient.getPriceSeries(signal),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  })
  const marketTrend = trend.data && trend.data.points.length >= 2 ? trend.data : undefined
  const chartTrend = marketTrend ?? demoOnionTrend()
  const dataLabel = marketTrend
    ? (marketTrend.simulated ? t('pages.home.onion.simulated') : '')
    : t('pages.home.onion.demo')

  return (
    <article className="onion-hero" aria-labelledby="onion-hero-title">
      <div className="onion-hero-copy">
        <p className="onion-market-label">
          {t('pages.home.onion.location')}{dataLabel && ` · ${dataLabel}`}
        </p>
        <h2 id="onion-hero-title">{t('pages.home.onion.title')}</h2>
        {marketTrend?.price_level && (
          <p className="onion-market-label">{t(`pages.home.onion.${marketTrend.price_level}`)}</p>
        )}
        <OnionTrendChart trend={chartTrend} />
        <Link className="onion-market-link" to={marketTrend && !marketTrend.simulated ? '/market' : demoMarketUrl()}>
          {t('pages.home.onion.openMarket')} <span aria-hidden="true">→</span>
        </Link>
      </div>
      <figure className="onion-hero-photo">
        <img src={`${import.meta.env.BASE_URL}onion-farmer.jpg`} width={642} height={557}
          alt={t('pages.home.onion.photoAlt')} />
      </figure>
    </article>
  )
}
