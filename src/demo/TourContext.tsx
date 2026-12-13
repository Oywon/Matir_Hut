import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { TOUR, readTourStep, saveTourStep, useDemoStatus } from './tour'

export function TourContext() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const index = readTourStep()
  const step = TOUR[index]
  const isDemoEntry = pathname === '/demo' || pathname === '/demo/live'
  const demo = useDemoStatus(Boolean(step) && !isDemoEntry)
  if (!demo.data?.enabled || !step || isDemoEntry) return null
  return <aside className="container market-feature-section" aria-label={t('build.why')}>
    <div className="content-card">
      <strong>{t('build.why')} · {t(`build.tourSteps.${step.key}.title`)}</strong>
      <p>{t(`build.tourSteps.${step.key}.why`)}</p>
      {step.key === 'authority' && <Link className="button button-outline" to="/public">
        {t('nav.publicSummary')}
      </Link>}
      {index < TOUR.length - 1 && <Link className="button button-outline" to={`/demo/live?step=${index + 1}`}>
        {t('build.nextStep')}
      </Link>}
      <button type="button" className="button button-quiet" onClick={() => {
        saveTourStep(-1)
        navigate('/demo/live')
      }}>{t('build.endTour')}</button>
    </div>
  </aside>
}
