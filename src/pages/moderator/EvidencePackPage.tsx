import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import {
  DeclaredVsActualReleaseChart,
  FairPriceCorridorChart,
} from '../../charts'
import {
  AlertBadge,
  Button,
  Card,
  CardHeader,
  DataSourceFooter,
  LoadingState,
  NoticeBanner,
  SelectField,
  SimulatedBadge,
  formatNumberBn,
} from '../../components'
import { EvidencePackAuditCard } from './EvidencePackAuditCard'
import { EvidencePackDraftEditor } from './EvidencePackDraftEditor'
import { fetchEvidencePackage } from './evidencePackApi'
import {
  MOCK_EVIDENCE_CASE_OPTIONS,
  MOCK_EVIDENCE_PACKS,
} from './mockEvidencePack'

type EvidencePackPageProps = {
  caseId?: string
  onBackToQueue?: () => void
}

export function EvidencePackPage({
  caseId: initialCaseId,
  onBackToQueue,
}: EvidencePackPageProps) {
  const [selectedCaseId, setSelectedCaseId] = useState(
    initialCaseId ?? MOCK_EVIDENCE_CASE_OPTIONS[0].id,
  )

  const packQuery = useQuery({
    queryKey: ['evidence-package', selectedCaseId],
    queryFn: () => fetchEvidencePackage(selectedCaseId),
    retry: 1,
  })

  const viewModel = packQuery.data ?? MOCK_EVIDENCE_PACKS['sim-case-101']
  const { pkg } = viewModel

  return (
    <main className="sh-public-shell">
      {(pkg.case.simulated || viewModel.isFallback || viewModel.aiDraftSimulated) && (
        <SimulatedBadge variant="banner" />
      )}

      <header className="sh-public-hero">
        <div>
          {onBackToQueue && (
            <div className="sh-no-print" style={{ marginBottom: 8 }}>
              <Button size="sm" variant="quiet" onClick={onBackToQueue}>
                <ArrowLeft size={15} aria-hidden="true" />
                মডারেটর কিউতে ফিরুন
              </Button>
            </div>
          )}
          <span className="sh-badge sh-badge-neutral">প্রমাণ প্যাক ও মানব অনুমোদন</span>
          <h1 className="sh-public-title">{pkg.case.title}</h1>
          <p className="sh-public-subtitle">{pkg.case.summary}</p>
        </div>

        <div className="sh-header-select sh-no-print">
          <SelectField
            label="মামলা নির্বাচন করুন"
            value={selectedCaseId}
            onChange={(e) => setSelectedCaseId(e.target.value)}
          >
            {initialCaseId &&
              !MOCK_EVIDENCE_CASE_OPTIONS.some((opt) => opt.id === initialCaseId) && (
                <option value={initialCaseId}>মামলা #{initialCaseId.slice(0, 8)}</option>
              )}
            {MOCK_EVIDENCE_CASE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </SelectField>
        </div>
      </header>

      {packQuery.isPending && <LoadingState title="প্রমাণ প্যাক লোড হচ্ছে…" />}

      {viewModel.fallbackReason && (
        <NoticeBanner tone="warning" message={viewModel.fallbackReason} />
      )}

      <Card>
        <CardHeader
          title="লেনদেন ও নির্দেশক সারসংক্ষেপ"
          subtitle={`${pkg.transaction.upazila}, ${pkg.transaction.district} · ফসল: ${pkg.transaction.crop} · তারিখ: ${pkg.transaction.sale_date.slice(0, 10)}`}
          action={<AlertBadge level={viewModel.alertLevel} />}
        />

        <div className="sh-kpi-grid">
          <Card subtle className="sh-kpi-card">
            <span className="sh-kpi-label">পরিমাণ</span>
            <strong className="sh-kpi-value">{pkg.transaction.quantity_kg} কেজি</strong>
            <span className="sh-kpi-note">অবস্থা: {pkg.transaction.status}</span>
          </Card>
          <Card subtle className="sh-kpi-card">
            <span className="sh-kpi-label">লেনদেনের দর</span>
            <strong className="sh-kpi-value">৳{pkg.transaction.price_per_kg}</strong>
            <span className="sh-kpi-note">প্রতি কেজি</span>
          </Card>
          <Card subtle className="sh-kpi-card">
            <span className="sh-kpi-label">সক্রিয় নির্দেশক</span>
            <strong className="sh-kpi-value">{formatNumberBn(viewModel.indicators.length)}টি</strong>
            <span className="sh-kpi-note">কেবল পর্যালোচনার সংকেত</span>
          </Card>
          <Card subtle className="sh-kpi-card">
            <span className="sh-kpi-label">প্রমাণ ও ফাইল</span>
            <strong className="sh-kpi-value">
              {formatNumberBn(pkg.evidence.length)} / {formatNumberBn(pkg.evidence_files.length)}
            </strong>
            <span className="sh-kpi-note">রেকর্ড / সংযুক্ত ফাইল</span>
          </Card>
        </div>

        <div className="sh-evp-grid" style={{ marginTop: 16 }}>
          <div>
            <strong>সক্রিয় নির্দেশক ও তথ্য উৎস</strong>
            <ul className="sh-plain-list" style={{ marginTop: 6 }}>
              {viewModel.indicators.map((ind) => (
                <li key={ind}>{ind}</li>
              ))}
              {viewModel.sources.map((src) => (
                <li key={src}>{src}</li>
              ))}
            </ul>
          </div>
          <div>
            <strong>অনিশ্চয়তা ও তথ্যের ঘাটতি (Uncertainty &amp; Data Gaps)</strong>
            <ul className="sh-plain-list" style={{ marginTop: 6 }}>
              {viewModel.uncertaintyNotes.map((note) => (
                <li key={note}>{note}</li>
              ))}
              {viewModel.dataGaps.map((gap) => (
                <li key={gap}>{gap}</li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      <div className="sh-public-grid">
        <FairPriceCorridorChart
          farmerReferencePrice={Number(pkg.transaction.price_per_kg)}
          subtitle={`${pkg.transaction.upazila} · লেনদেন দর বনাম ন্যায্য পরিসীমা`}
        />
        <DeclaredVsActualReleaseChart />
      </div>

      <EvidencePackAuditCard pkg={pkg} isFallback={viewModel.isFallback} />

      <EvidencePackDraftEditor
        key={`${pkg.case.id}-${viewModel.isFallback ? 'sim' : 'live'}`}
        viewModel={viewModel}
      />

      <DataSourceFooter
        sourceLabel={viewModel.sources[0] ?? 'Moderation Evidence Package'}
        updatedAt={pkg.case.created_at}
        simulated={viewModel.isFallback || viewModel.aiDraftSimulated}
        methodologyNote="মানব মডারেটরের অনুমোদন ছাড়া কোনো প্রমাণ প্যাক বা খসড়া সিস্টেমের বাইরে প্রেরিত হয় না।"
      />
    </main>
  )
}
