import { useState } from 'react'
import { Button, DataSourceFooter, SimulatedBadge } from '../../components'
import { AdminConfigSection } from './AdminConfigSection'
import { AuditLogViewer } from './AuditLogViewer'
import { INITIAL_RADAR_THRESHOLDS } from './mockAdminData'
import type { AdminTabKey } from './types'

const ADMIN_TABS: Array<{ key: AdminTabKey; label: string }> = [
  { key: 'all', label: 'সব বিভাগ' },
  { key: 'config', label: 'সূত্র ও থ্রেশহোল্ড কনফিগ' },
  { key: 'audit', label: 'অডিট লগ ও চেইন যাচাই' },
]

export function AdminDashboardPage() {
  const [activeTab, setActiveTab] = useState<AdminTabKey>('all')

  return (
    <main className="sh-public-shell">
      <SimulatedBadge variant="banner" />

      <header className="sh-public-hero">
        <div>
          <span className="sh-badge sh-badge-neutral">অ্যাডমিন কনফিগ ও অডিট · Admin Console</span>
          <h1 className="sh-public-title">মূল্য সূত্র, Radar থ্রেশহোল্ড ও অডিট চেইন যাচাই</h1>
          <p className="sh-public-subtitle">
            সূত্রের ইনপুট ও থ্রেশহোল্ড পরিবর্তন সংস্করণসহ নথিভুক্ত থাকে এবং হ্যাশ-চেইন যাচাই বাটন তাৎক্ষণিক অখণ্ডতা পরীক্ষা করে।
          </p>
        </div>

        <nav className="sh-tab-bar" aria-label="অ্যাডমিন বিভাগ">
          {ADMIN_TABS.map((tab) => (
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

      {(activeTab === 'all' || activeTab === 'config') && <AdminConfigSection />}

      {(activeTab === 'all' || activeTab === 'audit') && <AuditLogViewer />}

      <DataSourceFooter
        sourceLabel="Admin Config & AuditEvent Ledger"
        updatedAt={INITIAL_RADAR_THRESHOLDS.updatedAt}
        simulated
        methodologyNote="স্বাভাবিক সংরক্ষণ সময়সূচি (normal storage days) BARI/DAE উৎস নিশ্চিত না হওয়া পর্যন্ত প্লেসহোল্ডার।"
      />
    </main>
  )
}
