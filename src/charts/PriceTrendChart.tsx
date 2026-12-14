import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartCard } from './ChartCard'
import { ChartTooltip } from './ChartTooltip'
import { CHART_COLORS, formatBdt, formatShortDateBn } from './formatters'
import type { BaseChartProps, ChartProvenance, TrendPoint } from './types'

const EMPTY_PROVENANCE: ChartProvenance = {
  sourceLabel: 'তথ্য প্রস্তুত হচ্ছে',
  updatedAt: new Date(0),
  simulated: false,
  calculationSteps: [],
}

export function PriceTrendChart({
  data,
  provenance,
  title = 'দামের ধারার ইতিহাস',
  subtitle = 'পর্যবেক্ষণ ও নিশ্চিত বিক্রয়ের দাম (৳/কেজি)',
  loading,
  error,
  onRetry,
  className,
}: BaseChartProps<TrendPoint>) {
  const legend = (
    <div className="sh-chart-legend" aria-label="চার্ট নির্দেশিকা">
      <span className="sh-chart-legend-item">
        <span className="sh-chart-swatch" style={{ background: CHART_COLORS.corridorFill }} />
        দামের পরিসীমা
      </span>
      <span className="sh-chart-legend-item">
        <span className="sh-chart-swatch" style={{ background: CHART_COLORS.olive }} />
        দৈনিক গড়
      </span>
    </div>
  )

  if (!provenance) {
    return (
      <ChartCard
        title={title}
        subtitle={subtitle}
        provenance={EMPTY_PROVENANCE}
        loading={loading}
        error={error}
        isEmpty={!data?.length}
        onRetry={onRetry}
        legend={legend}
        className={className}
      >
        <div />
      </ChartCard>
    )
  }

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      provenance={provenance}
      loading={loading}
      error={error}
      isEmpty={!data?.length}
      emptyTitle="এই সময়ের জন্য কোনো দামের ইতিহাস নেই"
      emptyMessage="পর্যবেক্ষণ বা নিশ্চিত বিক্রয় জমা পড়লে এখানে ধারা দেখা যাবে।"
      onRetry={onRetry}
      legend={legend}
      className={className}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={formatShortDateBn}
            tick={{ fill: CHART_COLORS.axisText, fontSize: 11 }}
            axisLine={{ stroke: CHART_COLORS.grid }}
            tickLine={false}
          />
          <YAxis
            domain={['auto', 'auto']}
            tickFormatter={(v: number) => `৳${v}`}
            tick={{ fill: CHART_COLORS.axisText, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as TrendPoint | undefined
              if (!active || !point) return null
              return (
                <ChartTooltip
                  active={active}
                  title={formatShortDateBn(point.date)}
                  rows={[
                    {
                      label: 'দামের পরিসীমা',
                      value: `${formatBdt(point.minimum)} – ${formatBdt(point.maximum)}`,
                      color: CHART_COLORS.corridorFill,
                    },
                    {
                      label: 'দৈনিক গড়',
                      value: formatBdt(point.average),
                      color: CHART_COLORS.olive,
                    },
                  ]}
                  footer={`${point.observation_count}টি তথ্য · ${point.source_label}`}
                />
              )
            }}
          />
          <Area
            type="monotone"
            dataKey={(row: TrendPoint) => [row.minimum, row.maximum]}
            stroke={CHART_COLORS.corridorStroke}
            strokeWidth={1}
            fill={CHART_COLORS.corridorFill}
            fillOpacity={0.5}
            name="দামের পরিসীমা"
          />
          <Line
            type="monotone"
            dataKey="average"
            stroke={CHART_COLORS.olive}
            strokeWidth={2.4}
            dot={{ r: 3, fill: CHART_COLORS.olive, stroke: '#fff', strokeWidth: 1.5 }}
            activeDot={{ r: 6 }}
            connectNulls
            name="দৈনিক গড়"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
