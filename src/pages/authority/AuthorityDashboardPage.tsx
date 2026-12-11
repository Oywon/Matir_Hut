import { useQuery } from '@tanstack/react-query'
import { Eye, ShieldCheck } from 'lucide-react'
import {
  AlertTimelineChart,
  LotAgeDistributionChart,
  PriceSpreadChart,
} from '../../charts'
import {
  AlertBadge,
  Badge,
  Card,
  CardHeader,
  DataSourceFooter,
  DataTable,
  LoadingState,
  NoticeBanner,
  SimulatedBadge,
  formatNumberBn,
  type DataTableColumn,
} from '../../components'
import { fetchAuthorityOverview } from './authorityApi'
import { MOCK_AUTHORITY_OVERVIEW } from './mockAuthorityData'
import type { EscalationBriefingItem } from './types'

const BRIEFING_COLUMNS: DataTableColumn<EscalationBriefingItem>[] = [
  {
    key: 'briefingId',
    header: 'রেফারেন্স',
    render: (row) => <strong>{row.briefingId}</strong>,
  },
  {
    key: 'region',
    header: 'এলাকা',
    render: (row) => row.region,
  },
  {
    key: 'alertLevel',
    header: 'স্তর',
    render: (row) => <AlertBadge level={row.alertLevel} />,
  },
  {
    key: 'indicatorSummary',
    header: 'সমষ্টিগত সারসংক্ষেপ (নামবিহীন)',
    render: (row) => row.indicatorSummary,
  },
  {
    key: 'moderatorStatus',
    header: 'মডারেটর অবস্থা',
    render: (row) => <Badge tone="neutral">{row.moderatorStatus}</Badge>,
  },
]

export function AuthorityDashboardPage() {
  const overviewQuery = useQuery({
    queryKey: ['authority-overview'],
    queryFn: fetchAuthorityOverview,
    retry: 1,
  })

  const model = overviewQuery.data ?? MOCK_AUTHORITY_OVERVIEW

  return (
    <main className="sh-public-shell">
      {model.isFallback && <SimulatedBadge variant="banner" />}

      <header className="sh-public-hero">
        <div>
          <span className="sh-badge sh-badge-info">
            <Eye size={13} aria-hidden="true" />
            অথরিটি পোর্টাল · শুধুমাত্র পাঠযোগ্য (Read-Only)
          </span>
          <h1 className="sh-public-title">বাজার সূচক ও এস্কেলেশন ব্রিফিং</h1>
          <p className="sh-public-subtitle">
            নীতি-নির্ধারকদের জন্য সমষ্টিগত বাজার প্রবণতা ও মডারেটর-অনুমোদিত পর্যালোচনা সারসংক্ষেপ — কোনো ব্যক্তিগত নাম বা সম্পাদনা সুবিধা ছাড়া।
          </p>
        </div>
        <Badge tone="neutral">
          <ShieldCheck size={14} aria-hidden="true" />
          শুধুমাত্র পাঠযোগ্য (Read-Only)
        </Badge>
      </header>

      {overviewQuery.isPending && <LoadingState title="অথরিটি সূচক লোড হচ্ছে…" />}

      {model.fallbackReason && (
        <NoticeBanner tone="warning" message={model.fallbackReason} />
      )}

      <div className="sh-kpi-grid">
        <Card subtle className="sh-kpi-card">
          <span className="sh-kpi-label">সক্রিয় স্ক্রিনিং সংকেত</span>
          <strong className="sh-kpi-value">{formatNumberBn(model.activeScreeningFlags)}টি</strong>
          <span className="sh-kpi-note">কেবল পর্যালোচনার অনুরোধ</span>
        </Card>
        <Card subtle className="sh-kpi-card">
          <span className="sh-kpi-label">উর্ধ্বতন পর্যালোচনা (Red)</span>
          <strong className="sh-kpi-value">{formatNumberBn(model.escalatedCount)}টি</strong>
          <span className="sh-kpi-note">মানব মডারেটর কর্তৃক প্রেরিত</span>
        </Card>
        <Card subtle className="sh-kpi-card">
          <span className="sh-kpi-label">গোপনীয়তা সুরক্ষিত গ্রুপ</span>
          <strong className="sh-kpi-value">{formatNumberBn(model.suppressedGroupsCount)}টি</strong>
          <span className="sh-kpi-note">&lt;৫ কৃষক সীমায় সাপ্রেসড</span>
        </Card>
        <Card subtle className="sh-kpi-card">
          <span className="sh-kpi-label">পাইলট এলাকা ও ফসল</span>
          <strong className="sh-kpi-value">{model.district}</strong>
          <span className="sh-kpi-note">ফসল: পেঁয়াজ ({model.crop})</span>
        </Card>
      </div>

      <div className="sh-auth-grid">
        <PriceSpreadChart />
        <AlertTimelineChart />
      </div>

      <LotAgeDistributionChart />

      <Card>
        <CardHeader
          title="এস্কেলেশন ও পর্যালোচনা ব্রিফিং (নামবিহীন)"
          subtitle="অথরিটি ভিউ শুধুমাত্র সমষ্টিগত সূচক ও মডারেটর-প্রেরিত ব্রিফিং দেখে; কোনো একক ব্যক্তির নাম প্রদর্শিত হয় না।"
          action={model.isFallback ? <SimulatedBadge variant="pill" /> : undefined}
        />
        <DataTable
          columns={BRIEFING_COLUMNS}
          rows={model.briefings}
          getRowKey={(row) => row.briefingId}
          emptyTitle="কোনো এস্কেলেশন ব্রিফিং নেই"
        />
      </Card>

      <DataSourceFooter
        sourceLabel={model.calibrationStatus}
        updatedAt={model.updatedAt}
        simulated={model.isFallback}
        methodologyNote="অথরিটি পোর্টাল সম্পূর্ণ Read-only এবং গোপনীয়তা-সংরক্ষিত।"
      />
    </main>
  )
}
