import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { apiRequest } from '../api/client'
import { AppShell } from '../layout/AppShell'
import { PublicTools } from '../Workspaces'
import { PlaceholderCard } from './PlaceholderCard'
import { useDemoStatus } from '../demo/tour'

export function PublicPage() {
  const { t } = useTranslation()
  const demo = useDemoStatus()
  return (
    <AppShell>
      <main className="container market-main">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.public.eyebrow')}</span>
            <h1>{t('pages.public.title')}</h1>
            <p>{t('pages.public.subtitle')}</p>
          </div>
          <Link to="/farmer/price" className="button button-outline button-small">
            {t('nav.farmerPrice')} <ArrowRight size={14} />
          </Link>
        </div>
        <PublicTools api={apiRequest} />
        <Link to="/simulation" className="button button-outline">{t('build.simulator')}</Link>
        {demo.data?.enabled && <Link to="/demo/live" className="button button-outline">{t('build.tour')}</Link>}
      </main>
    </AppShell>
  )
}

export function DocsPage() {
  const { t } = useTranslation()
  return (
    <AppShell>
      <main className="container market-main">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.docs.eyebrow')}</span>
            <h1>{t('pages.docs.title')}</h1>
            <p>{t('pages.docs.subtitle')}</p>
          </div>
        </div>
        <div className="buyer-sections">
          <PlaceholderCard
            title={t('pages.docs.placeholderTitle')}
            description={t('pages.docs.placeholderBody')}
          />
          <PublicTools api={apiRequest} />
        </div>
      </main>
    </AppShell>
  )
}
