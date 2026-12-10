import { useState, type FormEvent } from 'react'
import { History, Settings, Wrench } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  InputField,
  NoticeBanner,
  type DataTableColumn,
} from '../../components'
import {
  createMarketObservation,
  expirePendingSales,
  upsertCostInput,
} from './adminApi'
import {
  INITIAL_CONFIG_CHANGE_LOG,
  INITIAL_COST_INPUT,
  INITIAL_OBSERVATION_INPUT,
  INITIAL_RADAR_THRESHOLDS,
} from './mockAdminData'
import type {
  ConfigChangeLogEntry,
  CostInputPayload,
  MarketObservationPayload,
  RadarThresholdConfig,
} from './types'

const CHANGE_LOG_COLUMNS: DataTableColumn<ConfigChangeLogEntry>[] = [
  {
    key: 'kind',
    header: 'ধরন',
    render: (row) => <Badge tone="neutral">{row.kind}</Badge>,
  },
  {
    key: 'summary',
    header: 'পরিবর্তনের বিবরণ',
    render: (row) => row.summary,
  },
  {
    key: 'persistedLive',
    header: 'সংরক্ষণ',
    render: (row) => (
      <Badge tone={row.persistedLive ? 'green' : 'yellow'}>
        {row.persistedLive ? 'লাইভ সার্ভার' : 'সিমুলেটেড'}
      </Badge>
    ),
  },
  {
    key: 'recordedAt',
    header: 'সময়',
    render: (row) => row.recordedAt.slice(0, 19).replace('T', ' '),
  },
]

export function AdminConfigSection() {
  const [costInput, setCostInput] = useState<CostInputPayload>(INITIAL_COST_INPUT)
  const [observation, setObservation] = useState<MarketObservationPayload>(
    INITIAL_OBSERVATION_INPUT,
  )
  const [thresholds, setThresholds] = useState<RadarThresholdConfig>(INITIAL_RADAR_THRESHOLDS)
  const [changeLog, setChangeLog] = useState<ConfigChangeLogEntry[]>(INITIAL_CONFIG_CHANGE_LOG)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{
    tone: 'success' | 'warning' | 'error'
    text: string
  } | null>(null)

  function appendLog(
    kind: ConfigChangeLogEntry['kind'],
    summary: string,
    persistedLive: boolean,
  ) {
    setChangeLog((prev) => [
      {
        id: `cfg-${Date.now()}`,
        kind,
        summary,
        actor: persistedLive ? 'Admin (Authenticated)' : 'Admin (Simulated)',
        persistedLive,
        recordedAt: new Date().toISOString(),
      },
      ...prev,
    ])
  }

  async function handleSaveCostInput(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const res = await upsertCostInput(costInput)
      appendLog(
        'formula',
        `${costInput.upazila}: ব্যয় ৳${costInput.cost_per_kg}, মার্জিন ${costInput.margin_rate}, রেঞ্জ ${costInput.range_rate}`,
        res.persistedLive,
      )
      setNotice({ tone: res.persistedLive ? 'success' : 'warning', text: res.message })
    } catch (error) {
      setNotice({
        tone: 'error',
        text: error instanceof Error ? error.message : 'সূত্র ইনপুট সংরক্ষণ করা যায়নি।',
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleAddObservation(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const res = await createMarketObservation(observation)
      appendLog(
        'observation',
        `${observation.market} (${observation.upazila}): ৳${observation.price_per_kg}/কেজি`,
        res.persistedLive,
      )
      setNotice({ tone: res.persistedLive ? 'success' : 'warning', text: res.message })
    } catch (error) {
      setNotice({
        tone: 'error',
        text: error instanceof Error ? error.message : 'বাজার পর্যবেক্ষণ সংরক্ষণ করা যায়নি।',
      })
    } finally {
      setBusy(false)
    }
  }

  function handleSaveThresholds(e: FormEvent) {
    e.preventDefault()
    const nextVersion = thresholds.version + 1
    const updatedAt = new Date().toISOString()
    setThresholds((prev) => ({ ...prev, version: nextVersion, updatedAt }))
    appendLog(
      'thresholds',
      `Radar থ্রেশহোল্ড v${nextVersion}: outlier ${thresholds.priceOutlierLowRatio}–${thresholds.priceOutlierHighRatio}, velocity > ${thresholds.farmerVelocityLimit}, storage placeholder = ${thresholds.normalStorageDaysPlaceholder} দিন`,
      false,
    )
    setNotice({
      tone: 'warning',
      text: `সংস্করণ v${nextVersion} স্থানীয় পরিবর্তন লগে সংরক্ষিত হয়েছে (গ্লোবাল /admin/config API ব্যাকএন্ডে যুক্ত হলে সরাসরি সিঙ্ক হবে)।`,
    })
  }

  async function handleRunExpiryJob() {
    setBusy(true)
    try {
      const res = await expirePendingSales()
      appendLog(
        'maintenance',
        `৪৮ ঘণ্টার অমীমাংসিত লেনদেন নিষ্পত্তি (${res.expiredCount}টি মেয়াদোত্তীর্ণ)`,
        res.persistedLive,
      )
      setNotice({
        tone: res.persistedLive ? 'success' : 'warning',
        text: res.persistedLive
          ? `${res.expiredCount}টি অমীমাংসিত লেনদেন unconfirmed হিসেবে চিহ্নিত হয়েছে।`
          : 'সিমুলেটেড মোডে রক্ষণাবেক্ষণ লগ রেকর্ড হয়েছে।',
      })
    } catch (error) {
      setNotice({
        tone: 'error',
        text: error instanceof Error ? error.message : 'মেয়াদোত্তীর্ণ কাজটি চালানো যায়নি।',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="sh-alert-list" aria-label="অ্যাডমিন সূত্র ও থ্রেশহোল্ড কনফিগারেশন">
      {notice && (
        <NoticeBanner
          tone={notice.tone}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      <div className="sh-adm-grid">
        <Card>
          <CardHeader
            title="১. ন্যায্য দামের সূত্র ইনপুট (PUT /admin/prices/cost-input)"
            subtitle="প্রতিটি পরিবর্তন সংস্করণসহ অডিট লগে সংরক্ষিত হয়।"
            action={<Settings size={19} aria-hidden="true" />}
          />
          <form className="sh-adm-form" onSubmit={(e) => void handleSaveCostInput(e)}>
            <div className="sh-adm-form-row">
              <InputField
                label="জেলা"
                value={costInput.district}
                required
                onChange={(e) => setCostInput({ ...costInput, district: e.target.value })}
              />
              <InputField
                label="উপজেলা"
                value={costInput.upazila}
                required
                onChange={(e) => setCostInput({ ...costInput, upazila: e.target.value })}
              />
            </div>
            <div className="sh-adm-form-row">
              <InputField
                label="উৎপাদন ব্যয় (৳/কেজি)"
                type="number"
                step="0.01"
                min="0.01"
                value={costInput.cost_per_kg}
                required
                onChange={(e) => setCostInput({ ...costInput, cost_per_kg: e.target.value })}
              />
              <InputField
                label="মার্জিন হার (যেমন 0.1500)"
                type="number"
                step="0.0001"
                min="0"
                max="1"
                value={costInput.margin_rate}
                required
                onChange={(e) => setCostInput({ ...costInput, margin_rate: e.target.value })}
              />
            </div>
            <div className="sh-adm-form-row">
              <InputField
                label="রেঞ্জ ব্যান্ড (যেমন 0.0500)"
                type="number"
                step="0.0001"
                min="0"
                max="1"
                value={costInput.range_rate}
                required
                onChange={(e) => setCostInput({ ...costInput, range_rate: e.target.value })}
              />
              <InputField
                label="তথ্যের উৎস"
                value={costInput.source_label}
                required
                minLength={3}
                onChange={(e) => setCostInput({ ...costInput, source_label: e.target.value })}
              />
            </div>
            <Button type="submit" variant="primary" loading={busy}>
              সূত্র ইনপুট সংরক্ষণ করুন
            </Button>
          </form>
        </Card>

        <Card>
          <CardHeader
            title="২. Radar থ্রেশহোল্ড ও প্লেসহোল্ডার কনফিগ"
            subtitle={`বর্তমান সংস্করণ: v${thresholds.version} · গ্লোবাল /admin/config endpoint পরবর্তীতে যুক্ত হবে`}
            action={<Badge tone="yellow">সংরক্ষণ সময়: প্লেসহোল্ডার</Badge>}
          />
          <form className="sh-adm-form" onSubmit={handleSaveThresholds}>
            <div className="sh-adm-form-row">
              <InputField
                label="নিম্ন আউটলায়ার অনুপাত"
                value={thresholds.priceOutlierLowRatio}
                required
                onChange={(e) =>
                  setThresholds({ ...thresholds, priceOutlierLowRatio: e.target.value })
                }
              />
              <InputField
                label="উচ্চ আউটলায়ার অনুপাত"
                value={thresholds.priceOutlierHighRatio}
                required
                onChange={(e) =>
                  setThresholds({ ...thresholds, priceOutlierHighRatio: e.target.value })
                }
              />
            </div>
            <div className="sh-adm-form-row">
              <InputField
                label="২৪ ঘণ্টায় লেনদেন সীমা"
                type="number"
                min={1}
                value={thresholds.farmerVelocityLimit}
                required
                onChange={(e) =>
                  setThresholds({
                    ...thresholds,
                    farmerVelocityLimit: Number(e.target.value) || 1,
                  })
                }
              />
              <InputField
                label="স্বাভাবিক সংরক্ষণ দিন (Placeholder)"
                type="number"
                min={1}
                hint="BARI/DAE উৎস নিশ্চিত না হওয়া পর্যন্ত প্লেসহোল্ডার"
                value={thresholds.normalStorageDaysPlaceholder}
                required
                onChange={(e) =>
                  setThresholds({
                    ...thresholds,
                    normalStorageDaysPlaceholder: Number(e.target.value) || 1,
                  })
                }
              />
            </div>
            <Button type="submit" variant="outline">
              থ্রেশহোল্ড খসড়া (v{thresholds.version + 1}) লগ করুন
            </Button>
          </form>
        </Card>
      </div>

      <div className="sh-adm-grid">
        <Card>
          <CardHeader
            title="৩. স্থানীয় বাজার পর্যবেক্ষণ যোগ (POST /admin/prices/observations)"
            subtitle="উৎস-চিহ্নিত বাজার দর যুক্ত করুন"
          />
          <form className="sh-adm-form" onSubmit={(e) => void handleAddObservation(e)}>
            <div className="sh-adm-form-row">
              <InputField
                label="বাজারের নাম"
                value={observation.market}
                required
                onChange={(e) => setObservation({ ...observation, market: e.target.value })}
              />
              <InputField
                label="দর (৳/কেজি)"
                type="number"
                step="0.01"
                min="0.01"
                value={observation.price_per_kg}
                required
                onChange={(e) =>
                  setObservation({ ...observation, price_per_kg: e.target.value })
                }
              />
            </div>
            <Button type="submit" variant="outline" loading={busy}>
              বাজার পর্যবেক্ষণ সংরক্ষণ করুন
            </Button>
          </form>
        </Card>

        <Card>
          <CardHeader
            title="৪. রক্ষণাবেক্ষণ কাজ (৪৮ ঘণ্টা মেয়াদোত্তীর্ণ)"
            subtitle="POST /maintenance/transactions/expire-pending"
            action={<Wrench size={18} aria-hidden="true" />}
          />
          <p style={{ margin: '0 0 12px', fontSize: 13 }}>
            ৪৮ ঘণ্টার মধ্যে ক্রেতা নিশ্চিত না করলে অমীমাংসিত লেনদেনগুলোকে <code>unconfirmed</code> হিসেবে চিহ্নিত করে।
          </p>
          <Button variant="outline" loading={busy} onClick={() => void handleRunExpiryJob()}>
            মেয়াদোত্তীর্ণ লেনদেন প্রক্রিয়া চালান
          </Button>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="কনফিগারেশন পরিবর্তনের লগ (Change History)"
          subtitle="সংস্করণভিত্তিক পরিবর্তনের অপরিবর্তনীয় তালিকা"
          action={<History size={18} aria-hidden="true" />}
        />
        <DataTable
          columns={CHANGE_LOG_COLUMNS}
          rows={changeLog}
          getRowKey={(row) => row.id}
        />
      </Card>
    </section>
  )
}
