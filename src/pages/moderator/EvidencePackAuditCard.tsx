import { useState } from 'react'
import { Download, FileCheck2, ShieldCheck } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  NoticeBanner,
  type DataTableColumn,
} from '../../components'
import { fetchEvidenceFileDownload } from './evidencePackApi'
import type {
  AuditEventEntry,
  EvidenceFileItem,
  EvidencePackageApi,
} from './evidencePackTypes'

type EvidencePackAuditCardProps = {
  pkg: EvidencePackageApi
  isFallback: boolean
}

const AUDIT_COLUMNS: DataTableColumn<AuditEventEntry>[] = [
  {
    key: 'event_type',
    header: 'ঘটনা (Event)',
    render: (row) => <strong>{row.event_type}</strong>,
  },
  {
    key: 'occurred_at',
    header: 'সময়',
    render: (row) => row.occurred_at.slice(0, 19).replace('T', ' '),
  },
  {
    key: 'payload_valid_json',
    header: 'JSON যাচাই',
    render: (row) => (
      <Badge tone={row.payload_valid_json ? 'green' : 'red'}>
        {row.payload_valid_json ? 'সঠিক' : 'ত্রুটিপূর্ণ'}
      </Badge>
    ),
  },
  {
    key: 'event_hash',
    header: 'হ্যাশ (Hash)',
    render: (row) => <code>{row.event_hash.slice(0, 14)}…</code>,
  },
]

export function EvidencePackAuditCard({
  pkg,
  isFallback,
}: EvidencePackAuditCardProps) {
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null)

  async function handleDownload(file: EvidenceFileItem) {
    if (isFallback) {
      setDownloadStatus(
        `${file.original_filename} (SHA-256: ${file.sha256.slice(0, 12)}…) — সিমুলেটেড মোডে ফাইল স্টোরেজ সংযুক্ত নয়।`,
      )
      return
    }
    try {
      const res = await fetchEvidenceFileDownload(file.id)
      if (res.requires_auth) {
        const link = document.createElement('a')
        link.href = res.download_url
        link.download = res.filename
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
      } else {
        window.open(res.download_url, '_blank', 'noopener,noreferrer')
      }
      setDownloadStatus(`${res.filename} এর নিরাপদ ডাউনলোড লিংক খোলা হয়েছে।`)
    } catch (error) {
      setDownloadStatus(
        error instanceof Error ? error.message : 'ফাইল ডাউনলোড লিংক পাওয়া যায়নি।',
      )
    }
  }

  const fileColumns: DataTableColumn<EvidenceFileItem>[] = [
    {
      key: 'original_filename',
      header: 'সংযুক্ত ফাইল',
      render: (row) => (
        <div>
          <strong>{row.original_filename}</strong>
          <div className="sh-kpi-note">{row.content_type}</div>
        </div>
      ),
    },
    {
      key: 'size_bytes',
      header: 'আকার',
      align: 'right',
      render: (row) => `${Math.max(1, Math.round(row.size_bytes / 1024))} KB`,
    },
    {
      key: 'sha256',
      header: 'SHA-256',
      render: (row) => <code>{row.sha256.slice(0, 12)}…</code>,
    },
    {
      key: 'action',
      header: 'সংগ্রহ',
      align: 'right',
      render: (row) => (
        <Button size="sm" variant="outline" onClick={() => void handleDownload(row)}>
          <Download size={14} aria-hidden="true" />
          ডাউনলোড
        </Button>
      ),
    },
  ]

  const combinedEvents = [...pkg.audit.case_events, ...pkg.audit.transaction_events]

  return (
    <Card>
      <CardHeader
        title="প্রমাণ নথি ও হ্যাশ-চেইন অডিট যাচাই"
        subtitle="অপরিবর্তনীয় অডিট লগ এবং ক্রিপ্টোগ্রাফিক চেকসাম"
        action={<ShieldCheck size={19} aria-hidden="true" />}
      />

      <div className="sh-mod-meta-row" style={{ marginBottom: 12 }}>
        <Badge tone={pkg.audit.case_chain_valid ? 'green' : 'red'}>
          মামলার অডিট চেইন: {pkg.audit.case_chain_valid ? 'অক্ষুণ্ণ' : 'অসামঞ্জস্যপূর্ণ'}
        </Badge>
        <Badge tone={pkg.audit.transaction_chain_valid ? 'green' : 'red'}>
          লেনদেন অডিট চেইন: {pkg.audit.transaction_chain_valid ? 'অক্ষুণ্ণ' : 'অসামঞ্জস্যপূর্ণ'}
        </Badge>
      </div>

      <div className="sh-evp-hash" style={{ marginBottom: 14 }}>
        <span className="sh-chart-legend-item">
          <FileCheck2 size={14} aria-hidden="true" />
          <strong>package_sha256:</strong> {pkg.package_sha256}
        </span>
      </div>

      {downloadStatus && (
        <div style={{ marginBottom: 12 }}>
          <NoticeBanner
            tone="warning"
            message={downloadStatus}
            onDismiss={() => setDownloadStatus(null)}
          />
        </div>
      )}

      <div className="sh-mod-section" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
        <strong>প্রমাণ ফাইলসমূহ ({pkg.evidence_files.length}টি)</strong>
        <DataTable
          columns={fileColumns}
          rows={pkg.evidence_files}
          getRowKey={(row) => row.id}
          emptyTitle="কোনো সংযুক্ত ফাইল নেই"
          emptyMessage="টেক্সট বা রেফারেন্স প্রমাণ নিচের লগে দেখানো হয়েছে।"
        />
      </div>

      <div className="sh-mod-section">
        <strong>অডিট লগ ইভেন্ট ({combinedEvents.length}টি)</strong>
        <DataTable
          columns={AUDIT_COLUMNS}
          rows={combinedEvents}
          getRowKey={(row) => row.id}
          emptyTitle="কোনো অডিট ইভেন্ট নেই"
        />
      </div>
    </Card>
  )
}
