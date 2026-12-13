import { useTranslation } from 'react-i18next'
import { apiRequest } from '../api/client'
import { useAuth } from '../auth/useAuth'
import { AppShell } from '../layout/AppShell'
import { StaffWorkspace } from '../Workspaces'
import { DemoAudit } from '../demo/DemoAudit'

export function ModeratorPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  return (
    <AppShell>
      <main className="container dashboard-main">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.moderator.eyebrow')}</span>
            <h1>{t('pages.moderator.title')}</h1>
            <p>{t('pages.moderator.subtitle')}</p>
          </div>
        </div>
        <StaffWorkspace api={apiRequest} role={user?.role === 'admin' ? 'admin' : 'moderator'} />
      </main>
    </AppShell>
  )
}

export function AdminPage() {
  const { t } = useTranslation()
  return (
    <AppShell>
      <main className="container dashboard-main">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.admin.eyebrow')}</span>
            <h1>{t('pages.admin.title')}</h1>
            <p>{t('pages.admin.subtitle')}</p>
          </div>
        </div>
        <StaffWorkspace api={apiRequest} role="admin" />
        <DemoAudit />
      </main>
    </AppShell>
  )
}

export function AuthorityPage() {
  const { t } = useTranslation()
  return (
    <AppShell>
      <main className="container dashboard-main">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.authority.eyebrow')}</span>
            <h1>{t('pages.authority.title')}</h1>
            <p>{t('pages.authority.subtitle')}</p>
          </div>
        </div>
        <StaffWorkspace api={apiRequest} role="authority" />
      </main>
    </AppShell>
  )
}
