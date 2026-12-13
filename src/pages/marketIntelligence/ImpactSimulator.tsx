import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { apiRequest } from '../../api/client'
import { formatNumericDisplay } from '../../i18n/format'
import { AppShell } from '../../layout/AppShell'

type Impact = {
  day: number
  scenario_available: boolean
  districts: string[]
  flag_day: number | null
  action_day: number | null
  points: Array<{ day: number } & Record<string, number>>
  counters: Record<string, number>
  parameters: Record<string, number>
  controls: Record<string, { min: number; max: number; step: number }>
  assumptions: Record<string, number>
  scenario_inputs: Record<string, number> | null
}

export function ImpactSimulator() {
  const { t, i18n } = useTranslation()
  const [district, setDistrict] = useState('Faridpur')
  const [day, setDay] = useState<number>()
  const [overrides, setOverrides] = useState<Record<string, string>>({})
  const params = new URLSearchParams({ district, ...overrides })
  if (day !== undefined) params.set('day', String(day))
  const request = useQuery({
    queryKey: ['impact', params.toString()],
    queryFn: ({ signal }) => apiRequest<Impact>(`/simulation/impact?${params}`, { skipAuth: true, signal }),
    placeholderData: keepPreviousData,
    retry: false,
  })
  const data = request.data
  const format = (value: number) => formatNumericDisplay(value, i18n.language)
  return <AppShell>
    <main id="main-content" className="container market-main">
      <h1>{t('build.simulator')}</h1>
      <p className="simulation-banner" role="note">{t('build.simulationNotice')}</p>
      {request.isPending && <p role="status">{t('common.loading')}</p>}
      {request.isError && <p role="alert">{t('common.errorTitle')}</p>}
      {data && <>
        <section className="content-card form-stack">
          <label>{t('build.district')}
            <select value={district} onChange={(event) => setDistrict(event.target.value)}>
              {data.districts.map((name) => <option key={name}>{name}</option>)}
              <option value="Dhaka">Dhaka</option>
            </select>
          </label>
          <label>{t('build.day', { day: format(day ?? data.day) })}
            <input type="range" min={1} max={data.assumptions.horizon_days} value={day ?? data.day}
              onChange={(event) => setDay(Number(event.target.value))} />
          </label>
          <div className="workspace-grid">
            {Object.entries(data.controls).map(([key, control]) => {
              const value = overrides[key] ?? data.parameters[key]
              return <label key={key}>{t(`build.parameter.${key}`)} {format(Number(value))}
                <input type="range" min={control.min} max={control.max} step={control.step} value={value}
                  onChange={(event) => setOverrides((current) => ({ ...current, [key]: event.target.value }))} />
              </label>
            })}
          </div>
        </section>
        {request.isFetching && <p role="status">{t('common.loading')}</p>}
        <dl className="workspace-grid market-feature-section" aria-busy={request.isFetching}>
          {Object.entries(data.counters).map(([key, value]) => <div className="content-card" key={key}>
            <dt>{t(`build.parameter.${key}`)}</dt><dd>{format(value)}</dd>
          </div>)}
        </dl>
        {!data.scenario_available && <p role="status">{t('build.noScenario')}</p>}
        {data.scenario_available && <div className="workspace-grid market-feature-section">
          {(['farm_gate', 'retail'] as const).map((market) => {
            const current = data.points.find((point) => point.day === data.day)
            return <section className="content-card market-feature-chart-card" key={market}>
              <h2>{t(`build.parameter.${market}`)}</h2>
              <p>{t('build.flagAction', { flag: data.flag_day, action: data.action_day })}</p>
              {current && <p>{t('build.chartValues', { without: format(current[`${market}_without`]),
                with: format(current[`${market}_with`]) })}</p>}
              <div className="market-feature-chart" aria-hidden="true">
                <ResponsiveContainer width="100%" height={235}>
                  <LineChart data={data.points} accessibilityLayer={false}>
                    <XAxis dataKey="day" type="number" domain={[1, data.assumptions.horizon_days]} />
                    <YAxis width={38} />
                    <Tooltip />
                    <Legend />
                    {data.flag_day && <ReferenceLine x={data.flag_day} stroke="#8f5c1c" strokeDasharray="4 4" />}
                    {data.action_day && <ReferenceLine x={data.action_day} stroke="#396f60" strokeDasharray="4 4" />}
                    <ReferenceLine x={data.day} stroke="#364b43" />
                    <Line dataKey={`${market}_without`} name={t('build.without')} stroke="#99512c" dot={false} isAnimationActive={false} />
                    <Line dataKey={`${market}_with`} name={t('build.with')} stroke="#28765d" dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
          })}
        </div>}
        <section className="content-card market-feature-section">
          <h2>{t('build.assumptions')}</h2>
          <dl>{Object.entries({ ...data.assumptions, ...data.scenario_inputs }).map(([key, value]) =>
            <div className="cost-line" key={key}><dt>{t(`build.parameter.${key}`)}</dt><dd>{format(value)}</dd></div>)}</dl>
          <p>{t('build.impactExplanation')}</p>
        </section>
      </>}
    </main>
  </AppShell>
}
