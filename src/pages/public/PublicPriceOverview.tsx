import { MapPin, ShieldCheck, TrendingUp } from 'lucide-react'
import {
  FairPriceCorridorChart,
  PriceSpreadChart,
  formatBdt,
} from '../../charts'
import {
  Card,
  CardHeader,
  DataSourceFooter,
  DataTable,
  EmptyState,
  SelectField,
  SimulatedBadge,
  formatNumberBn,
  type DataTableColumn,
} from '../../components'
import { FARIDPUR_UPAZILAS } from './mockPublicData'
import { buildFairPriceSeriesWithToday } from './publicApi'
import type {
  PriceRangeApiResponse,
  PublicMarketSummaryResponse,
  PublicSummaryGroup,
} from './types'

type PublicPriceOverviewProps = {
  upazila: string
  onUpazilaChange: (nextUpazila: string) => void
  fairRange: PriceRangeApiResponse
  marketSummary: PublicMarketSummaryResponse
  summaryIsFallback: boolean
}

const SUMMARY_COLUMNS: DataTableColumn<PublicSummaryGroup>[] = [
  {
    key: 'upazila',
    header: 'উপজেলা',
    render: (row) => <strong>{row.upazila}</strong>,
  },
  {
    key: 'average_price_per_kg',
    header: 'গড় বিক্রয়দর (নিকটতম ৳৫)',
    align: 'right',
    render: (row) => <strong>{formatBdt(row.average_price_per_kg)}/কেজি</strong>,
  },
  {
    key: 'transaction_count_band',
    header: 'নিশ্চিত লেনদেন ব্যান্ড',
    align: 'right',
    render: (row) => row.transaction_count_band,
  },
  {
    key: 'total_quantity_band',
    header: 'সমষ্টিগত পরিমাণ ব্যান্ড',
    align: 'right',
    render: (row) => row.total_quantity_band,
  },
]

export function PublicPriceOverview({
  upazila,
  onUpazilaChange,
  fairRange,
  marketSummary,
  summaryIsFallback,
}: PublicPriceOverviewProps) {
  const minPrice = Number(fairRange.minimum)
  const maxPrice = Number(fairRange.maximum)
  const costPrice = Number(fairRange.production_cost_per_kg)
  const { series, provenance } = buildFairPriceSeriesWithToday(fairRange)

  return (
    <section aria-label="আজকের বাজারদর ও উপজেলা সারসংক্ষেপ" className="sh-alert-list">
      <Card>
        <CardHeader
          title={`আজকের পেঁয়াজের ন্যায্য দামের পরিসীমা · ${fairRange.upazila}`}
          subtitle="উৎপাদন ব্যয় ও অনুমোদিত মার্জিন থেকে হিসাবকৃত নির্দেশনামূলক পরিসীমা (সরকারি নির্ধারিত মূল্য নয়)"
          action={
            <div className="sh-header-select">
              <SelectField
                label="উপজেলা নির্বাচন করুন"
                value={upazila}
                onChange={(event) => onUpazilaChange(event.target.value)}
              >
                {FARIDPUR_UPAZILAS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </SelectField>
            </div>
          }
        />

        <div className="sh-kpi-grid">
          <Card subtle className="sh-kpi-card">
            <span className="sh-kpi-label">ন্যায্য পরিসীমা (প্রতি কেজি)</span>
            <strong className="sh-kpi-value">
              {formatBdt(minPrice)} – {formatBdt(maxPrice)}
            </strong>
            <span className="sh-kpi-note">{fairRange.district} পাইলট</span>
          </Card>

          <Card subtle className="sh-kpi-card">
            <span className="sh-kpi-label">নিবন্ধিত উৎপাদন ব্যয়</span>
            <strong className="sh-kpi-value">{formatBdt(costPrice)}</strong>
            <span className="sh-kpi-note">কনফিগারেবল ইনপুট</span>
          </Card>

          <Card subtle className="sh-kpi-card">
            <span className="sh-kpi-label">স্থানীয় বাজার পর্যবেক্ষণ</span>
            <strong className="sh-kpi-value">
              {formatNumberBn(fairRange.market_observations.length)}টি
            </strong>
            <span className="sh-kpi-note">ব্যক্তি বা ব্যবসায়ীর নামবিহীন</span>
          </Card>

          <Card subtle className="sh-kpi-card">
            <span className="sh-kpi-label">গোপনীয়তা সীমা</span>
            <strong className="sh-kpi-value">
              ≥ {formatNumberBn(marketSummary.privacy_threshold)} জন
            </strong>
            <span className="sh-kpi-note">স্বতন্ত্র কৃষক নিশ্চিত বিক্রি</span>
          </Card>
        </div>

        <DataSourceFooter
          sourceLabel={fairRange.source_label}
          updatedAt={fairRange.updated_at}
          simulated={fairRange.simulated}
          methodologyNote={fairRange.methodology}
        />
      </Card>

      <div className="sh-public-grid">
        <FairPriceCorridorChart
          data={series}
          provenance={provenance}
          subtitle={`${fairRange.upazila}, ${fairRange.district} · পেঁয়াজ (প্রতি কেজি)`}
        />
        <PriceSpreadChart />
      </div>

      <div className="sh-public-grid">
        <Card>
          <CardHeader
            title="উপজেলাভিত্তিক সমষ্টিগত বাজার সারসংক্ষেপ"
            subtitle={marketSummary.contribution_method}
            action={<ShieldCheck size={19} aria-hidden="true" />}
          />

          {marketSummary.suppressed ? (
            <EmptyState
              title="পর্যাপ্ত স্বতন্ত্র অংশগ্রহণকারী নেই"
              message={`গোপনীয়তা সুরক্ষার নিয়মে প্রতি উপজেলায় অন্তত ${marketSummary.privacy_threshold} জন স্বতন্ত্র কৃষকের নিশ্চিত বিক্রি না থাকলে সংখ্যা প্রকাশ করা হয় না।`}
            />
          ) : (
            <DataTable
              columns={SUMMARY_COLUMNS}
              rows={marketSummary.groups}
              getRowKey={(row) => row.upazila}
            />
          )}

          <DataSourceFooter
            sourceLabel={marketSummary.source}
            updatedAt={fairRange.updated_at}
            simulated={summaryIsFallback}
            methodologyNote="সব সংখ্যা গোপনীয়তার জন্য ব্যান্ড আকারে এবং গড় দাম নিকটতম ৳৫-এ পূর্ণায়িত।"
          />
        </Card>

        <Card>
          <CardHeader
            title="সাম্প্রতিক স্থানীয় বাজার পর্যবেক্ষণ"
            subtitle="কেবল বাজারের নাম ও উৎস (ব্যক্তিগত তথ্য নেই)"
            action={<TrendingUp size={19} aria-hidden="true" />}
          />

          {!fairRange.market_observations.length ? (
            <EmptyState
              title="কোনো বাজার পর্যবেক্ষণ পাওয়া যায়নি"
              message="এই উপজেলার জন্য এখনো কোনো পর্যবেক্ষণ যোগ করা হয়নি।"
            />
          ) : (
            <div className="sh-obs-list">
              {fairRange.market_observations.map((obs, index) => (
                <div className="sh-obs-row" key={`${obs.market}-${index}`}>
                  <div className="sh-obs-meta">
                    <span className="sh-chart-legend-item">
                      <MapPin size={14} aria-hidden="true" />
                      <strong>{obs.market}</strong>
                    </span>
                    <small>{obs.source}</small>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {obs.simulated && <SimulatedBadge variant="pill" />}
                    <strong>{formatBdt(Number(obs.price_per_kg))}/কেজি</strong>
                  </div>
                </div>
              ))}
            </div>
          )}

          <DataSourceFooter
            sourceLabel={fairRange.source_label}
            updatedAt={fairRange.updated_at}
            simulated={fairRange.simulated}
          />
        </Card>
      </div>
    </section>
  )
}
