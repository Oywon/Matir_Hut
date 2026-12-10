import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ALERT_LEVEL_META, type AlertLevel } from '../components'
import { ChartCard } from './ChartCard'
import { ChartTooltip } from './ChartTooltip'
import {
  ALERT_LEVEL_ORDER,
  ALERT_SERIES_COLOR,
  CHART_COLORS,
  formatCountBn,
  formatShortDateBn,
} from './formatters'
import { MOCK_ALERT_TIMELINE, MOCK_ALERT_TIMELINE_PROVENANCE } from './mockData'
import type { AlertTimelineFilterHandlers, AlertTimelinePoint, BaseChartProps } from './types'

type AlertTimelineChartProps = BaseChartProps<AlertTimelinePoint> & AlertTimelineFilterHandlers

export function AlertTimelineChart({
  data = MOCK_ALERT_TIMELINE,
  provenance = MOCK_ALERT_TIMELINE_PROVENANCE,
  title = 'সতর্কতা সংকেতের সময়রেখা (Radar)',
  subtitle = 'অস্বাভাবিক ধারা পর্যবেক্ষণ — মানব পর্যালোচনার জন্য',
  activeLevel = null,
  onSelectPoint,
  onSelectLevel,
  loading,
  error,
  onRetry,
  className,
}: AlertTimelineChartProps) {
  const legend = (
    <div className="sh-chart-legend" aria-label="সতর্কতার স্তর">
      {ALERT_LEVEL_ORDER.map((level) => {
        const meta = ALERT_LEVEL_META[level]
        const pressed = activeLevel === level
        if (onSelectLevel) {
          return (
            <button
              key={level}
              type="button"
              className="sh-chart-legend-btn sh-chart-legend-item"
              aria-pressed={pressed}
              onClick={() => onSelectLevel(level)}
            >
              <span className="sh-chart-swatch" style={{ background: ALERT_SERIES_COLOR[level] }} />
              <span>{meta.labelBn}</span>
            </button>
          )
        }
        return (
          <span key={level} className="sh-chart-legend-item">
            <span className="sh-chart-swatch" style={{ background: ALERT_SERIES_COLOR[level] }} />
            <span>{meta.labelBn}</span>
          </span>
        )
      })}
    </div>
  )

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      provenance={provenance}
      loading={loading}
      error={error}
      isEmpty={!data.length}
      onRetry={onRetry}
      legend={legend}
      className={className}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={formatShortDateBn}
            tick={{ fill: CHART_COLORS.axisText, fontSize: 11 }}
            axisLine={{ stroke: CHART_COLORS.grid }}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tickFormatter={formatCountBn}
            tick={{ fill: CHART_COLORS.axisText, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={36}
          />
          <Tooltip
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as AlertTimelinePoint | undefined
              if (!active || !point) return null
              return (
                <ChartTooltip
                  active={active}
                  title={formatShortDateBn(point.date)}
                  rows={ALERT_LEVEL_ORDER.map((level) => ({
                    label: ALERT_LEVEL_META[level].labelBn,
                    value: `${formatCountBn(point[level])}টি`,
                    color: ALERT_SERIES_COLOR[level],
                  }))}
                  footer="সংকেত কেবল পর্যালোচনার অনুরোধ; দোষারোপ নয়।"
                />
              )
            }}
          />
          {ALERT_LEVEL_ORDER.map((level: AlertLevel) => {
            const dimmed = activeLevel != null && activeLevel !== level
            return (
              <Bar
                key={level}
                dataKey={level}
                stackId="alerts"
                fill={ALERT_SERIES_COLOR[level]}
                fillOpacity={dimmed ? 0.25 : 0.92}
                cursor={onSelectPoint || onSelectLevel ? 'pointer' : undefined}
                onClick={(_bar, index) => {
                  const point = data[index]
                  if (point) onSelectPoint?.(point)
                  onSelectLevel?.(level)
                }}
                name={ALERT_LEVEL_META[level].labelBn}
              />
            )
          })}
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
