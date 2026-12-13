import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QRCodeSVG } from 'qrcode.react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { apiRequest } from '../../api/client'
import { useAuth } from '../../auth/useAuth'
import { formatDate, formatNumericDisplay, formatTimestamp } from '../../i18n/format'
import { AppShell } from '../../layout/AppShell'

type Stage = { stage: string; time?: string; role?: string; verified: boolean | null; days_elapsed?: number }
type Passport = { lot_id?: string; public_code?: string; simulated: boolean; chain_verified: boolean; stages: Stage[] }

export function LotPassport({ mode }: { mode: 'private' | 'transaction' | 'public' }) {
  const { id = '' } = useParams()
  const { t, i18n } = useTranslation()
  const { user, isLoading } = useAuth()
  const queryClient = useQueryClient()
  const publicView = mode === 'public'
  const path = `/${{ private: 'lots', transaction: 'transactions', public: 'public/passport' }[mode]}/${encodeURIComponent(id)}${publicView ? '' : '/passport'}`
  const key = ['passport', path, publicView ? null : user?.id]
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => apiRequest<Passport>(path, { signal, skipAuth: publicView }),
    enabled: publicView || Boolean(user),
    retry: false,
  })
  const publish = useMutation({
    mutationFn: (lotId: string) => apiRequest<Passport>(`/lots/${encodeURIComponent(lotId)}/passport/share`, { method: 'POST' }),
    onSuccess: (data) => queryClient.setQueryData(key, data),
  })
  const passport = query.data
  const publicPath = passport?.public_code ? `/passport/${passport.public_code}` : null
  const language = i18n.language
  return <AppShell>
    <main id="main-content" className="container market-main">
      <h1>{t('build.passport')}</h1>
      {!publicView && !isLoading && !user && <Link to="/login">{t('nav.login')}</Link>}
      {(isLoading || query.isFetching) && <p role="status">{t('common.loading')}</p>}
      {query.isError && <p role="alert">{t('build.passportUnavailable')}</p>}
      {passport && <section className="content-card">
        {passport.simulated && <p className="simulation-banner">{t('common.simulatedNotice')}</p>}
        <p>{passport.chain_verified ? t('build.verified') : t('build.unverified')}</p>
        <ol className="market-passport-stages">
          {passport.stages.map((entry) => <li className="review-item" key={entry.stage}>
            <strong>{t(`build.stage.${entry.stage}`)}</strong>
            {entry.verified == null ? <p>{t('build.notRecorded')}</p> : <p>
              {entry.role && `${t(`build.role.${entry.role}`)} · `}
              {entry.time && (entry.time.includes('T') ? formatTimestamp(entry.time, language) : formatDate(entry.time, language))}
              {entry.days_elapsed != null && t('build.elapsed', { days: formatNumericDisplay(entry.days_elapsed, language) })}
              {' · '}{entry.verified ? t('build.verified') : t('build.unverified')}
            </p>}
          </li>)}
        </ol>
        {publicPath && <div className="market-passport-share">
          <QRCodeSVG value={new URL(publicPath, window.location.origin).href} title={t('build.publicPassport')} />
          <Link to={publicPath} className="button button-outline">{t('build.publicPassport')}</Link>
        </div>}
        {!publicPath && passport.lot_id && user?.role === 'buyer' && <>
          <p>{t('build.shareDetails')}</p>
          <button className="button button-outline" disabled={publish.isPending} type="button"
            onClick={() => passport.lot_id && publish.mutate(passport.lot_id)}>{t('build.share')}</button>
          {publish.isError && <p role="alert">{t('common.errorTitle')}</p>}
        </>}
      </section>}
    </main>
  </AppShell>
}
