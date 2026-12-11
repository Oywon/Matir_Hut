import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartCard } from './ChartCard'
import { ChartTooltip } from './ChartTooltip'
import { CHART_COLORS, formatBdt, formatShortDateBn } from './formatters'
import { MOCK_FAIR_PRICE_PROVENANCE, MOCK_FAIR_PRICE_SERIES } from './mockData'
import type { BaseChartProps, FairPricePoint } from './types'

type FairPriceCorridorChartProps = BaseChartProps<FairPricePoint> & {
  farmerReferencePrice?: number
}

export function FairPriceCorridorChart({
  data = MOCK_FAIR_PRICE_SERIES,
  provenance = MOCK_FAIR_PRICE_PROVENANCE,
  title = 'ন্যায্য দামের পরিসীমা বনাম বিক্রয়দর',
  subtitle = 'ফরিদপুর সদর · পেঁয়াজ (প্রতি কেজি)',
  farmerReferencePrice,
  loading,
  error,
  onRetry,
  className,
}: FairPriceCorridorChartProps) {
  const legend = (
    <div className="sh-chart-legend" aria-label="চার্ট নির্দেশিকা">
      <span className="sh-chart-legend-item">
        <span className="sh-chart-swatch" style={{ background: CHART_COLORS.corridorFill }} />
        ন্যায্য দামের পরিসীমা
      </span>
      <span className="sh-chart-legend-item">
        <span className="sh-chart-swatch" style={{ background: CHART_COLORS.olive }} />
        মধ্যম ন্যায্য দর
      </span>
      <span className="sh-chart-legend-item">
        <span className="sh-chart-swatch" style={{ background: CHART_COLORS.gold }} />
        কৃষকের বিক্রয়দর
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
              const point = payload?.[0]?.payload as FairPricePoint | undefined
              if (!active || !point) return null
              const rows: Array<{ label: string; value: string; color: string }> = [
                {
                  label: 'ন্যায্য পরিসীমা',
                  value: `${formatBdt(point.fairMin)} – ${formatBdt(point.fairMax)}`,
                  color: CHART_COLORS.corridorFill,
                },
                {
                  label: 'মধ্যম ন্যায্য দর',
                  value: formatBdt(point.fairMid),
                  color: CHART_COLORS.olive,
                },
              ]
              if (point.farmerPrice != null) {
                rows.push({
                  label: 'কৃষকের বিক্রয়দর',
                  value: formatBdt(point.farmerPrice),
                  color: CHART_COLORS.gold,
                })
              }
              return (
                <ChartTooltip active={active} title={formatShortDateBn(point.date)} rows={rows} />
              )
            }}
          />
          <Area
            type="monotone"
            dataKey={(row: FairPricePoint) => [row.fairMin, row.fairMax]}
            stroke={CHART_COLORS.corridorStroke}
            strokeWidth={1}
            fill={CHART_COLORS.corridorFill}
            fillOpacity={0.55}
            name="ন্যায্য দামের পরিসীমা"
          />
          <Line
            type="monotone"
            dataKey="fairMid"
            stroke={CHART_COLORS.olive}
            strokeWidth={2}
            strokeDasharray="4 4"
            dot={false}
            name="মধ্যম ন্যায্য দর"
          />
          <Line
            type="monotone"
            dataKey="farmerPrice"
            stroke={CHART_COLORS.gold}
            strokeWidth={2.4}
            dot={{ r: 4, fill: CHART_COLORS.gold, stroke: '#fff', strokeWidth: 1.5 }}
            activeDot={{ r: 6 }}
            connectNulls
            name="কৃষকের বিক্রয়দর"
          />
          {farmerReferencePrice != null && (
            <ReferenceLine
              y={farmerReferencePrice}
              stroke={CHART_COLORS.red}
              strokeDasharray="3 3"
              label={{
                value: `আপনার দর: ${formatBdt(farmerReferencePrice)}`,
                fill: CHART_COLORS.red,
                fontSize: 11,
                position: 'insideTopRight',
              }}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
