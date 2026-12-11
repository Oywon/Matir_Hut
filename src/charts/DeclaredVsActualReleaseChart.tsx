import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartCard } from './ChartCard'
import { ChartTooltip } from './ChartTooltip'
import { CHART_COLORS, formatCountBn, formatKg } from './formatters'
import { MOCK_RELEASE_COMPARISON, MOCK_RELEASE_PROVENANCE } from './mockData'
import type { BaseChartProps, ReleaseComparisonPoint } from './types'

export function DeclaredVsActualReleaseChart({
  data = MOCK_RELEASE_COMPARISON,
  provenance = MOCK_RELEASE_PROVENANCE,
  title = 'ঘোষিত বনাম প্রকৃত মজুত ছাড়',
  subtitle = 'সময়ভিত্তিক তুলনা (কেজি) — ব্যবধান মানেই অনিয়ম নয়',
  loading,
  error,
  onRetry,
  className,
}: BaseChartProps<ReleaseComparisonPoint>) {
  const legend = (
    <div className="sh-chart-legend" aria-label="মজুত ছাড় নির্দেশিকা">
      <span className="sh-chart-legend-item">
        <span className="sh-chart-swatch" style={{ background: CHART_COLORS.moss }} />
        ঘোষিত প্রত্যাশিত ছাড়
      </span>
      <span className="sh-chart-legend-item">
        <span className="sh-chart-swatch" style={{ background: CHART_COLORS.gold }} />
        প্রকৃত নথিভুক্ত ছাড়
      </span>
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
            dataKey="period"
            tick={{ fill: CHART_COLORS.axisText, fontSize: 11 }}
            axisLine={{ stroke: CHART_COLORS.grid }}
            tickLine={false}
          />
          <YAxis
            tickFormatter={formatCountBn}
            tick={{ fill: CHART_COLORS.axisText, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as ReleaseComparisonPoint | undefined
              if (!active || !point) return null
              const diff = point.actualKg - point.declaredKg
              const diffLabel = diff >= 0 ? `+${formatKg(diff)}` : formatKg(diff)
              return (
                <ChartTooltip
                  active={active}
                  title={point.period}
                  rows={[
                    { label: 'ঘোষিত ছাড়', value: formatKg(point.declaredKg), color: CHART_COLORS.moss },
                    { label: 'প্রকৃত ছাড়', value: formatKg(point.actualKg), color: CHART_COLORS.gold },
                  ]}
                  footer={`প্রত্যাশিত বনাম প্রকৃত পার্থক্য: ${diffLabel}`}
                />
              )
            }}
          />
          <Bar
            dataKey="declaredKg"
            fill={CHART_COLORS.moss}
            radius={[6, 6, 0, 0]}
            name="ঘোষিত প্রত্যাশিত ছাড়"
          />
          <Bar
            dataKey="actualKg"
            fill={CHART_COLORS.gold}
            radius={[6, 6, 0, 0]}
            name="প্রকৃত নথিভুক্ত ছাড়"
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
