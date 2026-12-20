import { t } from '../../i18n'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Button,
  DataSourceFooter,
  LoadingState,
  NoticeBanner,
  SimulatedBadge,
} from '../../components'
import { MethodologySection } from './MethodologySection'
import { PublicPriceOverview } from './PublicPriceOverview'
import { PublicStockIndicators } from './PublicStockIndicators'
import { MOCK_FAIR_RANGE_BY_UPAZILA, MOCK_PUBLIC_SUMMARY } from './mockPublicData'
import { fetchPublicFairRange, fetchPublicMarketSummary } from './publicApi'
import type { PublicTabKey } from './types'

const TABS: Array<{ key: PublicTabKey; label: string }> = [
  { key: 'all', label: 'সব তথ্য একসাথে' },
  { key: 'prices', label: 'আজকের দাম' },
  { key: 'stocks', label: 'সমষ্টিগত মজুত' },
  { key: 'methodology', label: 'পদ্ধতি ও গোপনীয়তা' },
]

export function PublicDashboardPage() {
  const [upazila, setUpazila] = useState('Faridpur Sadar')
  const [activeTab, setActiveTab] = useState<PublicTabKey>('all')
  const [dismissedNotice, setDismissedNotice] = useState(false)

  const fairRangeQuery = useQuery({
    queryKey: ['public-fair-range', upazila],
    queryFn: () => fetchPublicFairRange(upazila),
    retry: 1,
  })

  const summaryQuery = useQuery({
    queryKey: ['public-market-summary', 'Faridpur'],
    queryFn: () => fetchPublicMarketSummary('Faridpur', 'onion'),
    retry: 1,
  })

  const fairRangeResult = fairRangeQuery.data ?? {
    data: MOCK_FAIR_RANGE_BY_UPAZILA[upazila] ?? MOCK_FAIR_RANGE_BY_UPAZILA['Faridpur Sadar'],
    isFallback: true,
  }
  const summaryResult = summaryQuery.data ?? {
    data: MOCK_PUBLIC_SUMMARY,
    isFallback: true,
  }

  const fallbackMessages = [
    fairRangeResult.fallbackReason,
    summaryResult.fallbackReason,
  ].filter(Boolean)

  const isSimulatedOverall =
    fairRangeResult.data.simulated ||
    fairRangeResult.isFallback ||
    summaryResult.isFallback

  return (
    <main className="sh-public-shell">
      <SimulatedBadge variant="banner" />

      <header className="sh-public-hero">
        <div>
          <span className="sh-badge sh-badge-neutral">জনসাধারণের ড্যাশবোর্ড · ফরিদপুর পাইলট</span>
          <h1 className="sh-public-title">{t('nav.bengali')} · {t('nav.public')}</h1>
          <p className="sh-public-subtitle">
            উপজেলাভিত্তিক পেঁয়াজের নির্দেশনামূলক ন্যায্য দাম, নামবিহীন সমষ্টিগত মজুত সূচক এবং হিসাবের স্বচ্ছ পদ্ধতি।
          </p>
        </div>

        <nav className="sh-tab-bar" aria-label="পাবলিক ড্যাশবোর্ড বিভাগ">
          {TABS.map((tab) => (
            <Button
              key={tab.key}
              size="sm"
              variant={activeTab === tab.key ? 'primary' : 'outline'}
              aria-pressed={activeTab === tab.key}
              onClick={() => setActiveTab(tab.key)}
            >
              {tab.label}
            </Button>
          ))}
        </nav>
      </header>

      {(fairRangeQuery.isPending || summaryQuery.isPending) && (
        <LoadingState title="সর্বশেষ বাজার তথ্য যাচাই করা হচ্ছে…" />
      )}

      {!dismissedNotice && fallbackMessages.length > 0 && (
        <NoticeBanner
          tone="warning"
          message={fallbackMessages.join(' ')}
          onDismiss={() => setDismissedNotice(true)}
        />
      )}

      {(activeTab === 'all' || activeTab === 'prices') && (
        <PublicPriceOverview
          upazila={upazila}
          onUpazilaChange={(next) => {
            setUpazila(next)
            setDismissedNotice(false)
          }}
          fairRange={fairRangeResult.data}
          marketSummary={summaryResult.data}
          summaryIsFallback={summaryResult.isFallback}
        />
      )}

      {(activeTab === 'all' || activeTab === 'stocks') && <PublicStockIndicators />}

      {(activeTab === 'all' || activeTab === 'methodology') && <MethodologySection />}

      <DataSourceFooter
        sourceLabel={`${fairRangeResult.data.source_label} · ${summaryResult.data.source}`}
        updatedAt={fairRangeResult.data.updated_at}
        simulated={isSimulatedOverall}
        methodologyNote="এই পৃষ্ঠায় কোনো কৃষক, ক্রেতা বা গুদাম মালিকের নাম দেখানো হয় না; কেবল সমষ্টিগত ও পাইলট তথ্য প্রদর্শিত।"
      />
    </main>
  )
}
