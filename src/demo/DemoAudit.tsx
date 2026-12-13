import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { apiRequest } from '../api/client'
import { useDemoStatus } from './tour'

export function DemoAudit() {
  const { t } = useTranslation()
  const mode = useDemoStatus()
  const verify = useMutation({ mutationFn: () => apiRequest<{ valid: boolean }>('/admin/audit/verify') })
  const simulate = useMutation({
    mutationFn: () => apiRequest<{ detected?: boolean }>('/demo/audit/simulate-tamper'),
  })
  return <section className="content-card market-feature-section">
    <h2>{t('build.verify')}</h2>
    <button type="button" className="button button-outline" disabled={verify.isPending}
      onClick={() => verify.mutate()}>{t('build.verify')}</button>
    {verify.data && <p role="status">{t(verify.data.valid ? 'build.verified' : 'build.unverified')}</p>}
    {mode.data?.enabled && <>
      <button type="button" className="button button-outline" disabled={simulate.isPending}
        onClick={() => simulate.mutate()}>{t('build.tamper')}</button>
      {simulate.data && <p role="status">{t(simulate.data.detected ? 'build.tamperDetected' : 'build.tamperUnavailable')}</p>}
    </>}
    {(verify.isError || simulate.isError) && <p role="alert">{t('common.errorTitle')}</p>}
  </section>
}
