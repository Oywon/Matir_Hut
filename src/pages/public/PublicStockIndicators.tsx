import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import {
  DeclaredVsActualReleaseChart,
  LotAgeDistributionChart,
  type LotAgeBucket,
} from '../../charts'
import { Card, CardHeader, NoticeBanner, SimulatedBadge } from '../../components'

export function PublicStockIndicators() {
  const [selectedBucket, setSelectedBucket] = useState<LotAgeBucket | null>(null)

  return (
    <section aria-label="সমষ্টিগত মজুত সূচক" className="sh-alert-list">
      <Card>
        <CardHeader
          title="সমষ্টিগত মজুত ও ছাড়ের সূচক (নামবিহীন)"
          subtitle="জনসমক্ষে কেবল উপজেলা ও বয়সভিত্তিক সমষ্টিগত সূচক দেখানো হয় — কোনো কৃষক, ক্রেতা বা গুদামের নাম প্রকাশ করা হয় না।"
          action={<SimulatedBadge variant="pill" />}
        />

        <div className="sh-public-hero">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <ShieldCheck size={17} aria-hidden="true" />
            <span>
              ৫ জনের কম স্বতন্ত্র অংশগ্রহণকারী থাকলে গোপনীয়তা রক্ষায় সংশ্লিষ্ট বয়স শ্রেণি সীমিত (&lt;৫) হিসেবে প্রদর্শিত হয়।
            </span>
          </div>
        </div>

        {selectedBucket && (
          <div style={{ marginTop: 12 }}>
            <NoticeBanner
              tone={selectedBucket.suppressed ? 'warning' : 'success'}
              message={
                selectedBucket.suppressed
                  ? `${selectedBucket.ageBand}: গোপনীয়তা সুরক্ষার কারণে (<৫ অংশগ্রহণকারী) বিস্তারিত সংখ্যা প্রদর্শিত হয়নি।`
                  : `নির্বাচিত শ্রেণি: ${selectedBucket.ageBand} — সমষ্টিগত ${selectedBucket.lotCount}টি লট (${selectedBucket.quantityKg} কেজি)।`
              }
              onDismiss={() => setSelectedBucket(null)}
            />
          </div>
        )}
      </Card>

      <div className="sh-public-grid">
        <LotAgeDistributionChart
          selectedAgeBand={selectedBucket?.ageBand ?? null}
          onSelectBucket={(bucket) =>
            setSelectedBucket((prev) => (prev?.ageBand === bucket.ageBand ? null : bucket))
          }
        />
        <DeclaredVsActualReleaseChart />
      </div>
    </section>
  )
}
