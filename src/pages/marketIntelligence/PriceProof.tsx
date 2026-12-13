import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import { apiRequest } from '../../api/client'
import type { PriceRange } from '../../api/types'
import { formatNumericDisplay } from '../../i18n/format'

export function PriceProof({ price }: { price: PriceRange }) {
  const { t, i18n } = useTranslation()
  const [offer, setOffer] = useState('')
  const [submitted, setSubmitted] = useState('')
  const params = new URLSearchParams({ crop: price.crop, district: price.district, upazila: price.upazila })
  if (price.as_of) params.set('date', price.as_of)
  params.set('offer', submitted)
  const comparison = useQuery({
    queryKey: ['price-proof', params.toString()],
    queryFn: ({ signal }) => apiRequest<PriceRange>(`/prices/fair?${params}`, { skipAuth: true, signal }),
    enabled: Boolean(submitted && price.provenance),
    retry: false,
  })
  const components = price.components
  if (!components || !price.provenance) return null
  const format = (value: string | number) => formatNumericDisplay(value, i18n.language)
  const contributions = price.weighted_contributions
  const rows = contributions ? [
    { label: t('build.component.production_cost_per_kg'), base: 0, amount: Number(contributions.cost) },
    { label: t('build.component.margin_per_kg'), base: Number(contributions.cost), amount: Number(contributions.margin) },
    { label: t('build.component.local_reference_per_kg'), base: Number(contributions.cost_plus_margin),
      amount: Number(contributions.reference) },
  ] : []
  const result = comparison.data?.offer_comparison
  const statusClass = result ? { green: 'status-confirmed', amber: 'status-pending', red: 'status-disputed' }[result.status] : ''
  return (
    <section className="content-card market-proof">
      <h2>{t('build.priceProof')}</h2>
      <p className="status-pill status-confirmed">{t('build.rules', price.provenance)}</p>
      <dl>
        {Object.entries(components).map(([key, value]) => (
          <div className="cost-line" key={key}>
            <dt>{t(`build.component.${key}`)}</dt>
            <dd>{value == null ? t('build.notRecorded') : new Intl.NumberFormat(i18n.language, {
              maximumFractionDigits: 20,
            }).format(Number(value))}</dd>
          </div>
        ))}
      </dl>
      <p>{t('build.priceFormula')}</p>
      {rows.length > 0 && <div className="market-feature-chart" aria-hidden="true">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={rows} layout="vertical" accessibilityLayer={false}>
            <XAxis type="number" />
            <YAxis dataKey="label" type="category" width={92} />
            <Bar dataKey="base" stackId="proof" fill="transparent" isAnimationActive={false} />
            <Bar dataKey="amount" stackId="proof" fill="var(--green, #347764)" isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>}
      <form className="form-stack" onSubmit={(event) => { event.preventDefault(); setSubmitted(offer) }}>
        <label>{t('build.offer')}<input type="number" required min="0" max="9999999999.99" step="0.01"
          value={offer} onChange={(event) => { setOffer(event.target.value); setSubmitted('') }} /></label>
        <button className="button button-outline" type="submit">{t('build.compare')}</button>
      </form>
      {comparison.isFetching && <p role="status">{t('common.loading')}</p>}
      {comparison.isError && <p role="alert">{t('common.errorTitle')}</p>}
      {result && <p role="status" className={`status-pill ${statusClass}`}>
        {result.status === 'green' ? t('build.offerMeets') : t('build.offerBelow', {
          status: t(`build.${result.status}`), amount: format(result.gap_bdt_per_ton),
        })}
      </p>}
    </section>
  )
}
