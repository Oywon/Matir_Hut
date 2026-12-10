import { useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Button } from '../components'
import { ChartCard } from './ChartCard'
import { ChartTooltip } from './ChartTooltip'
import { CHART_COLORS, formatCountBn, formatKg } from './formatters'
import { MOCK_LOT_AGE_BUCKETS, MOCK_LOT_AGE_PROVENANCE } from './mockData'
import type { BaseChartProps, LotAgeBucket, LotAgeFilterHandlers } from './types'

type LotAgeMetric = 'quantityKg' | 'lotCount'

type LotAgeDistributionChartProps = BaseChartProps<LotAgeBucket> & LotAgeFilterHandlers

export function LotAgeDistributionChart({
  data = MOCK_LOT_AGE_BUCKETS,
  provenance = MOCK_LOT_AGE_PROVENANCE,
  title = 'সমষ্টিগত লট বয়স বিভাজন',
  subtitle = 'নাম ও পরিচয়বিহীন সমষ্টিগত মজুত বয়স (গোপনীয়তা সুরক্ষিত)',
  selectedAgeBand = null,
  onSelectBucket,
  loading,
  error,
  onRetry,
  className,
}: LotAgeDistributionChartProps) {
  const [metric, setMetric] = useState<LotAgeMetric>('quantityKg')

  const chartData = data.map((bucket) => ({
    ...bucket,
    displayValue: bucket.suppressed ? 0 : bucket[metric],
  }))

  const headerAction = (
    <div className="sh-chart-controls" role="group" aria-label="পরিমাপ পরিবর্তন">
      <Button
        size="sm"
        variant={metric === 'quantityKg' ? 'primary' : 'outline'}
        aria-pressed={metric === 'quantityKg'}
        onClick={() => setMetric('quantityKg')}
      >
        পরিমাণ (কেজি)
      </Button>
      <Button
        size="sm"
        variant={metric === 'lotCount' ? 'primary' : 'outline'}
        aria-pressed={metric === 'lotCount'}
        onClick={() => setMetric('lotCount')}
      >
        লট সংখ্যা
      </Button>
    </div>
  )

  const legend = (
    <div className="sh-chart-legend">
      <span className="sh-chart-legend-item">
        <span className="sh-chart-swatch" style={{ background: CHART_COLORS.moss }} />
        প্রকাশযোগ্য সমষ্টিগত শ্রেণি
      </span>
      {data.some((b) => b.suppressed) && (
        <span className="sh-chart-legend-item">
          <span className="sh-chart-swatch" style={{ background: CHART_COLORS.grid }} />
          গোপনীয়তার স্বার্থে সীমিত (&lt;৫ অংশগ্রহণকারী)
        </span>
      )}
    </div>
  )

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      headerAction={headerAction}
      provenance={provenance}
      loading={loading}
      error={error}
      isEmpty={!data.length}
      onRetry={onRetry}
      legend={legend}
      className={className}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="ageBand"
            tick={{ fill: CHART_COLORS.axisText, fontSize: 11 }}
            axisLine={{ stroke: CHART_COLORS.grid }}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tickFormatter={(v: number) =>
              metric === 'quantityKg' ? `${formatCountBn(v)}` : formatCountBn(v)
            }
            tick={{ fill: CHART_COLORS.axisText, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip
            content={({ active, payload }) => {
              const bucket = payload?.[0]?.payload as LotAgeBucket | undefined
              if (!active || !bucket) return null
              if (bucket.suppressed) {
                return (
                  <ChartTooltip
                    active={active}
                    title={bucket.ageBand}
                    rows={[
                      {
                        label: 'অবস্থা',
                        value: 'সীমিত (<৫ অংশগ্রহণকারী)',
                        color: CHART_COLORS.grid,
                      },
                    ]}
                    footer="গোপনীয়তা সুরক্ষার কারণে ক্ষুদ্র গোষ্ঠীর তথ্য প্রদর্শিত হয়নি।"
                  />
                )
              }
              return (
                <ChartTooltip
                  active={active}
                  title={bucket.ageBand}
                  rows={[
                    { label: 'মোট পরিমাণ', value: formatKg(bucket.quantityKg), color: CHART_COLORS.moss },
                    { label: 'লট সংখ্যা', value: `${formatCountBn(bucket.lotCount)}টি`, color: CHART_COLORS.olive },
                  ]}
                />
              )
            }}
          />
          <Bar
            dataKey="displayValue"
            radius={[6, 6, 0, 0]}
            cursor={onSelectBucket ? 'pointer' : undefined}
            onClick={(_bar, index) => {
              const bucket = data[index]
              if (bucket) onSelectBucket?.(bucket)
            }}
          >
            {chartData.map((entry) => {
              const isSelected = selectedAgeBand != null && selectedAgeBand === entry.ageBand
              const fill = entry.suppressed
                ? CHART_COLORS.grid
                : isSelected
                  ? CHART_COLORS.gold
                  : CHART_COLORS.moss
              return <Cell key={entry.ageBand} fill={fill} />
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
