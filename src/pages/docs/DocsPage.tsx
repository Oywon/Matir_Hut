import { t } from '../../i18n'
import { useState } from 'react'
import { BookOpen, GitBranch } from 'lucide-react'
import {
  Badge,
  Card,
  CardHeader,
  DataSourceFooter,
  EmptyState,
  InputField,
  NoticeBanner,
  formatNumberBn,
} from '../../components'
import { MarkdownRenderer } from './MarkdownRenderer'
import { filterDocs, loadDocsCatalog } from './docsLoader'

const FLOW_STEPS = [
  { step: '০১. ন্যায্য দাম', detail: 'উৎপাদন ব্যয় + মার্জিন ও বাজারদরের ব্যাখ্যা' },
  { step: '০২. বিক্রি জমা', detail: 'কৃষক বিক্রি এন্ট্রি করেন (pending)' },
  { step: '০৩. ক্রেতা নিশ্চিত', detail: 'সম্মতিতে যাচাইকৃত লট ও মজুত ঘোষণা' },
  { step: '০৪. অডিট ও Radar', detail: 'SHA-256 হ্যাশ চেইন ও স্ক্রিনিং সংকেত' },
  { step: '০৫. মানব পর্যালোচনা', detail: 'মডারেটরের প্রমাণ যাচাই ও চূড়ান্ত সিদ্ধান্ত' },
] as const

export function DocsPage() {
  const catalog = loadDocsCatalog()
  const [search, setSearch] = useState('')
  const visibleEntries = filterDocs(catalog.entries, search)
  const [selectedSlug, setSelectedSlug] = useState(catalog.entries[0]?.slug ?? 'overview')

  const activeDoc =
    visibleEntries.find((entry) => entry.slug === selectedSlug) ?? visibleEntries[0] ?? null

  return (
    <main className="sh-public-shell">
      <header className="sh-public-hero">
        <div>
          <span className="sh-badge sh-badge-neutral">
            <BookOpen size={13} aria-hidden="true" />
            ডকুমেন্টেশন পোর্টাল · /docs
          </span>
          <h1 className="sh-public-title">{t('nav.bengali')} · {t('nav.details')}</h1>
          <p className="sh-public-subtitle">
            প্ল্যাটফর্মের সারসংক্ষেপ, লট প্রবাহ, ভূমিকা, সতর্কতা স্তর, মূল্যায়ন এবং রোডম্যাপ।
          </p>
        </div>
        <Badge tone={catalog.hasRepoDocs ? 'green' : 'yellow'}>
          {catalog.hasRepoDocs ? 'রিপো docs/ ফাইল' : 'প্লেসহোল্ডার ডকুমেন্ট'}
        </Badge>
      </header>

      {!catalog.hasRepoDocs && (
        <NoticeBanner
          tone="warning"
          message="রিপোজিটরিতে এখনো docs/ ফোল্ডার যুক্ত হয়নি। docs/*.md ফাইল যোগ হলে এই পৃষ্ঠা স্বয়ংক্রিয়ভাবে সেগুলো রেন্ডার করবে; এখন পাইলট রূপরেখা প্রদর্শিত হচ্ছে।"
        />
      )}

      <div className="sh-docs-layout">
        <Card className="sh-no-print">
          <CardHeader title="সূচিপত্র" subtitle={`${formatNumberBn(visibleEntries.length)}টি নথি`} />
          <div style={{ marginBottom: 12 }}>
            <InputField
              label="ডকুমেন্ট খুঁজুন"
              placeholder="শিরোনাম বা বিষয় লিখুন…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {!visibleEntries.length ? (
            <EmptyState
              title="কোনো নথি পাওয়া যায়নি"
              message="অনুসন্ধান শব্দ পরিবর্তন করে দেখুন।"
            />
          ) : (
            <nav className="sh-docs-nav" aria-label="ডকুমেন্ট তালিকা">
              {visibleEntries.map((entry) => (
                <button
                  key={entry.slug}
                  type="button"
                  className="sh-docs-nav-btn"
                  aria-current={activeDoc?.slug === entry.slug ? 'page' : undefined}
                  onClick={() => setSelectedSlug(entry.slug)}
                >
                  <span>{entry.title}</span>
                  <small>{entry.category}</small>
                </button>
              ))}
            </nav>
          )}
        </Card>

        <div className="sh-alert-list">
          {activeDoc ? (
            <>
              {(activeDoc.slug.includes('flow') || activeDoc.slug === 'overview') && (
                <Card>
                  <CardHeader
                    title="কাজের মূল ধাপ (System Flow)"
                    subtitle="বিক্রি থেকে মানব পর্যালোচনা পর্যন্ত স্বচ্ছ প্রক্রিয়া"
                    action={<GitBranch size={18} aria-hidden="true" />}
                  />
                  <div className="sh-docs-flow">
                    {FLOW_STEPS.map((item) => (
                      <div key={item.step} className="sh-docs-flow-step">
                        <strong>{item.step}</strong>
                        <span>{item.detail}</span>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              <Card>
                <CardHeader
                  title={activeDoc.title}
                  subtitle={activeDoc.path}
                  action={
                    <Badge tone={activeDoc.fromRepoDocs ? 'green' : 'yellow'}>
                      {activeDoc.fromRepoDocs ? 'Repo docs/' : 'Placeholder'}
                    </Badge>
                  }
                />
                <MarkdownRenderer content={activeDoc.content} />
              </Card>
            </>
          ) : (
            <Card>
              <EmptyState title="কোনো ডকুমেন্ট নির্বাচিত নয়" />
            </Card>
          )}
        </div>
      </div>

      <DataSourceFooter
        sourceLabel={catalog.hasRepoDocs ? 'Repository docs/**/*.md' : 'Masterplan Section 7.5 Built-in Docs'}
        updatedAt="2026-12-09T18:00:00Z"
        simulated={!catalog.hasRepoDocs}
        methodologyNote="নিরাপত্তার স্বার্থে raw HTML ইনজেকশন ছাড়াই Pure-React Markdown পার্সার ব্যবহৃত হয়েছে।"
      />
    </main>
  )
}
