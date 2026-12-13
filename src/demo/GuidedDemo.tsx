import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../auth/useAuth'
import { AppShell } from '../layout/AppShell'
import { TOUR, saveTourStep, useDemoStatus } from './tour'

export function GuidedDemo() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const [password, setPassword] = useState('')
  const navigate = useNavigate()
  const client = useQueryClient()
  const { login, user } = useAuth()
  const demo = useDemoStatus()
  const active = TOUR[Number(params.get('step') ?? 0)]
  const switchRole = useMutation({
    mutationFn: async (index: number) => {
      const step = TOUR[index]
      const phone = step.role ? demo.data?.accounts[step.role] : undefined
      if (phone && user?.phone !== phone) await login({ phone, password })
      return index
    },
    onSuccess: (index) => {
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'demo-status' })
      saveTourStep(index)
      navigate(TOUR[index].path)
    },
  })
  return <AppShell>
    <main id="main-content" className="container demo-launcher">
      <h1>{t('build.tour')}</h1>
      {demo.isPending && <p role="status">{t('common.loading')}</p>}
      {demo.isError && <p role="alert">{t('common.errorTitle')}</p>}
      {demo.data && !demo.data.enabled && <p>{t('build.demoDisabled')}</p>}
      {demo.data?.enabled && <>
        <p className="simulation-banner">{t('common.simulatedNotice')}</p>
        <div className="demo-role-grid">
          {TOUR.map((step, index) => <article className="demo-role-card" key={step.key}>
            <h2>{t(`build.tourSteps.${step.key}.title`)}</h2>
            <p>{t(`build.tourSteps.${step.key}.why`)}</p>
            <Link className="button button-outline" to={`/demo/live?step=${index}`}>{t('build.selectStep')}</Link>
          </article>)}
        </div>
        {active && <form className="content-card form-stack market-feature-section" onSubmit={(event) => {
          event.preventDefault()
          switchRole.mutate(TOUR.indexOf(active))
        }}>
          <h2>{t(`build.tourSteps.${active.key}.title`)}</h2>
          {active.role && user?.phone !== demo.data.accounts[active.role] &&
            <label>{t('build.demoPassword')}<input type="password" autoComplete="current-password" value={password}
              onChange={(event) => setPassword(event.target.value)} required /></label>}
          <button className="button button-primary" disabled={switchRole.isPending}>{t('build.openStep')}</button>
          {switchRole.isError && <p role="alert">{t('build.demoLoginError')}</p>}
        </form>}
      </>}
    </main>
  </AppShell>
}
