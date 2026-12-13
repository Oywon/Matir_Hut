import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { apiRequest } from '../../api/client'
import { formatNumericDisplay } from '../../i18n/format'

type Flag = {
  type: string
  entity_id?: string
  entity_type?: string
  alert_id?: string
  moderation_case_id?: string | null
  count?: number
  simulated?: boolean
  priority?: 'normal' | 'high'
  status?: string
  explanation: string
  indicators?: { name: string; value: string | number | null; threshold: string | number | null; fired: boolean }[]
  holding_lens?: {
    available: boolean; holding_days: number; median: number; mad: number; robust_score: number | null
    distribution?: number[]
  }
}

function HoldingLens({ lens }: { lens: NonNullable<Flag['holding_lens']> }) {
  const { t, i18n } = useTranslation()
  const format = (value: number) => formatNumericDisplay(value, i18n.language)
  if (!lens.available) return <p>{t('build.baselineUnavailable')}</p>
  const distribution = lens.distribution ?? []
  const maxDays = Math.max(lens.holding_days, ...distribution, 1)
  const position = (value: number) => `${(value / maxDays) * 100}%`
  return <div>
    <strong>{t('build.holdingLens')}</strong>
    <p>{t('build.holdingStats', {
      days: format(lens.holding_days), median: format(lens.median), mad: format(lens.mad),
      score: lens.robust_score == null ? '—' : format(lens.robust_score),
    })}</p>
    <div className="market-holding-strip" aria-hidden="true">
      {[...new Set(distribution)].map((days) => <i key={days} style={{ insetInlineStart: position(days) }} />)}
      <b style={{ insetInlineStart: position(lens.holding_days) }} />
    </div>
  </div>
}

export function RadarReview({ role }: { role: string }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const radar = useQuery({
    queryKey: ['radar', role],
    queryFn: ({ signal }) => apiRequest<{ flags: Flag[] }>('/moderation/radar', { signal }),
  })
  const reviewer = role === 'moderator' || role === 'admin'
  const openReview = useMutation({
    mutationFn: (id: string) => apiRequest('/moderation/cases', {
      method: 'POST',
      body: JSON.stringify({ transaction_id: id, source: 'radar', title: 'Stock review', summary: 'Unusual pattern, please review.' }),
    }),
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: ['cases'] }), client.invalidateQueries({ queryKey: ['radar'] })]),
  })
  return <section className="content-card">
    <h2>{t('pages.moderator.title')}</h2>
    <p>{t('build.calibration')}</p>
    {radar.isPending && <p role="status">{t('common.loading')}</p>}
    {(radar.isError || openReview.isError) && <p role="alert">{t('common.errorTitle')}</p>}
    {openReview.isSuccess && <p role="status">{t('build.reviewSaved')}</p>}
    {radar.data && !radar.data.flags.length && <p>{t('build.noFlags')}</p>}
    {radar.data?.flags.map((flag) => <article className="review-item" key={flag.alert_id ?? `${flag.type}-${flag.entity_id ?? flag.simulated}`}>
      <strong>{flag.priority ? t(`build.priority.${flag.priority}`) : t('build.reviewNotice')}</strong>
      {flag.simulated && <span className="status-pill status-pending">{t('common.simulatedBadge')}</span>}
      {flag.priority && <p>{t('build.reviewNotice')}</p>}
      {flag.count !== undefined && <p>{t('build.alertCount', { count: flag.count })}</p>}
      {!flag.priority && reviewer && <p>{flag.explanation}</p>}
      {flag.indicators && <ul>
        {flag.indicators.map((indicator) => <li key={indicator.name}>
          {t('build.threshold', { name: t(`build.indicator.${indicator.name}`, { defaultValue: indicator.name }),
            value: indicator.value ?? '—', threshold: indicator.threshold ?? '—' })}
          {indicator.fired && ` · ${t('build.thresholdExceeded')}`}
        </li>)}
      </ul>}
      {flag.holding_lens && <HoldingLens lens={flag.holding_lens} />}
      {reviewer && flag.entity_type === 'transaction' && flag.entity_id && !flag.moderation_case_id &&
        <button type="button" className="button button-outline" disabled={openReview.isPending}
          onClick={() => flag.entity_id && openReview.mutate(flag.entity_id)}>{t('build.openReview')}</button>}
    </article>)}
  </section>
}
