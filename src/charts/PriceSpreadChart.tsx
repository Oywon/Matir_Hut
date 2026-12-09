import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartCard } from './ChartCard'
import { ChartTooltip } from './ChartTooltip'
import { CHART_COLORS, formatBdt, formatShortDateBn } from './formatters'
import { MOCK_PRICE_SPREAD_PROVENANCE, MOCK_PRICE_SPREAD_SERIES } from './mockData'
import type { BaseChartProps, PriceSpreadPoint } from './types'

export function PriceSpreadChart({
  data = MOCK_PRICE_SPREAD_SERIES,
  provenance = MOCK_PRICE_SPREAD_PROVENANCE,
  title = 'খামার, পাইকারি ও খুচরা দামের ব্যবধান',
  subtitle = 'স্তরভিত্তিক দৈনিক গড় দর (৳/কেজি)',
  loading,
  error,
  onRetry,
  className,
}: BaseChartProps<PriceSpreadPoint>) {
  const legend = (
    <div className="sh-chart-legend" aria-label="স্তরভিত্তিক নির্দেশিকা">
      <span className="sh-chart-legend-item">
        <span className="sh-chart-swatch" style={{ background: CHART_COLORS.olive }} />
        খামার পর্যায়
      </span>
      <span className="sh-chart-legend-item">
        <span className="sh-chart-swatch" style={{ background: CHART_COLORS.gold }} />
        পাইকারি
      </span>
      <span className="sh-chart-legend-item">
        <span className="sh-chart-swatch" style={{ background: CHART_COLORS.red }} />
        খুচরা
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
        <LineChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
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
              const point = payload?.[0]?.payload as PriceSpreadPoint | undefined
              if (!active || !point) return null
              const spread = point.retail - point.farmGate
              const spreadPct = point.farmGate > 0 ? (spread / point.farmGate) * 100 : 0
              return (
                <ChartTooltip
                  active={active}
                  title={formatShortDateBn(point.date)}
                  rows={[
                    { label: 'খামার পর্যায়', value: formatBdt(point.farmGate), color: CHART_COLORS.olive },
                    { label: 'পাইকারি', value: formatBdt(point.wholesale), color: CHART_COLORS.gold },
                    { label: 'খুচরা', value: formatBdt(point.retail), color: CHART_COLORS.red },
                  ]}
                  footer={`খামার–খুচরা ব্যবধান: ${formatBdt(spread)} (${spreadPct.toFixed(0)}%)`}
                />
              )
            }}
          />
          <Line
            type="monotone"
            dataKey="farmGate"
            stroke={CHART_COLORS.olive}
            strokeWidth={2.4}
            dot={{ r: 3 }}
            name="খামার পর্যায়"
          />
          <Line
            type="monotone"
            dataKey="wholesale"
            stroke={CHART_COLORS.gold}
            strokeWidth={2.2}
            strokeDasharray="5 3"
            dot={{ r: 3 }}
            name="পাইকারি"
          />
          <Line
            type="monotone"
            dataKey="retail"
            stroke={CHART_COLORS.red}
            strokeWidth={2.4}
            dot={{ r: 3 }}
            name="খুচরা"
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
