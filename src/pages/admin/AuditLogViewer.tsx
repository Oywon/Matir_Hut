import { useState } from 'react'
import { ShieldAlert, ShieldCheck } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  InputField,
  NoticeBanner,
  SelectField,
  SimulatedBadge,
  type DataTableColumn,
} from '../../components'
import { verifyAuditChain } from './adminApi'
import { DEMO_AUDIT_ENTITY_IDS, MOCK_AUDIT_CHAINS } from './mockAdminData'
import type { AuditEntityType, AuditLogRow, AuditVerifyResult } from './types'

const AUDIT_COLUMNS: DataTableColumn<AuditLogRow>[] = [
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
    key: 'previous_hash',
    header: 'পূর্ববর্তী হ্যাশ',
    render: (row) => <code>{row.previous_hash ? `${row.previous_hash.slice(0, 12)}…` : 'GENESIS'}</code>,
  },
  {
    key: 'event_hash',
    header: 'এন্ট্রি হ্যাশ',
    render: (row) => <code>{row.event_hash.slice(0, 14)}…</code>,
  },
  {
    key: 'payload_valid_json',
    header: 'পেলোড',
    render: (row) => (
      <Badge tone={row.payload_valid_json === false ? 'red' : 'green'}>
        {row.payload_valid_json === false ? 'অসামঞ্জস্য' : 'বৈধ'}
      </Badge>
    ),
  },
]

export function AuditLogViewer() {
  const [entityType, setEntityType] = useState<AuditEntityType>('transaction')
  const [entityId, setEntityId] = useState(DEMO_AUDIT_ENTITY_IDS.transaction)
  const [simulateTamper, setSimulateTamper] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<AuditVerifyResult>({
    entityType: 'transaction',
    entityId: DEMO_AUDIT_ENTITY_IDS.transaction,
    chainValid: true,
    events: MOCK_AUDIT_CHAINS.transaction,
    checkedAt: '2026-12-09T18:00:00Z',
    isFallback: true,
    note: 'যাচাই শুরু করতে "চেইন যাচাই করুন (Verify chain)" বাটনে ক্লিক করুন।',
  })

  function handleEntityTypeChange(nextType: AuditEntityType) {
    setEntityType(nextType)
    setEntityId(DEMO_AUDIT_ENTITY_IDS[nextType])
  }

  async function handleVerify() {
    setBusy(true)
    try {
      const verified = await verifyAuditChain(entityType, entityId, simulateTamper)
      setResult(verified)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader
        title="অডিট লগ ভিউয়ার ও হ্যাশ-চেইন যাচাই (Verify chain)"
        subtitle="প্রতিটি এন্ট্রি SHA-256 হ্যাশ দিয়ে যুক্ত — UPDATE/DELETE ডাটাবেস ট্রিগার দ্বারা নিষিদ্ধ।"
        action={
          <Badge tone={result.chainValid ? 'green' : 'red'}>
            {result.chainValid ? (
              <>
                <ShieldCheck size={14} aria-hidden="true" />
                অডিট চেইন অক্ষুণ্ণ (Verified)
              </>
            ) : (
              <>
                <ShieldAlert size={14} aria-hidden="true" />
                চেইনে ত্রুটি শনাক্ত হয়েছে
              </>
            )}
          </Badge>
        }
      />

      <div className="sh-adm-verify-bar" style={{ marginBottom: 14 }}>
        <SelectField
          label="এনটিটি ধরন"
          value={entityType}
          onChange={(e) => handleEntityTypeChange(e.target.value as AuditEntityType)}
        >
          <option value="transaction">লেনদেন (Transaction)</option>
          <option value="lot">মজুত লট (Lot)</option>
          <option value="case">মডারেটর মামলা (Case)</option>
        </SelectField>

        <InputField
          label="রেকর্ড আইডি (Entity ID)"
          value={entityId}
          onChange={(e) => setEntityId(e.target.value)}
        />

        <Button variant="primary" loading={busy} onClick={() => void handleVerify()}>
          <ShieldCheck size={16} aria-hidden="true" />
          চেইন যাচাই করুন (Verify chain)
        </Button>
      </div>

      <label className="sh-evp-check-item" style={{ marginBottom: 14 }}>
        <input
          type="checkbox"
          checked={simulateTamper}
          onChange={(e) => setSimulateTamper(e.target.checked)}
        />
        <span>টেম্পার সিমুলেশন (Tamper test): চেইনের একটি সারিতে পরিবর্তনের ফলাফল পরীক্ষা করুন</span>
      </label>

      <div style={{ marginBottom: 14 }}>
        <NoticeBanner
          tone={result.chainValid ? 'success' : 'error'}
          message={`${result.entityType} (${result.entityId}) — ${result.chainValid ? 'চেইন যাচাই সফল' : 'প্রথম ভাঙা লিংক শনাক্ত'}${result.note ? ` · ${result.note}` : ''}`}
        />
      </div>

      <div className="sh-mod-meta-row" style={{ marginBottom: 10 }}>
        {result.isFallback && <SimulatedBadge variant="pill" />}
        <span>সর্বশেষ যাচাই: {result.checkedAt.slice(0, 19).replace('T', ' ')}</span>
      </div>

      <DataTable
        columns={AUDIT_COLUMNS}
        rows={result.events}
        getRowKey={(row) => row.id}
        emptyTitle="কোনো অডিট এন্ট্রি পাওয়া যায়নি"
      />
    </Card>
  )
}
