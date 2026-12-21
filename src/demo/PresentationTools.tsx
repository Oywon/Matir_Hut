import { useId, useState } from 'react'
import { ArrowRight, MapPin, Sprout } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { AppShell } from '../layout/AppShell'
import { useAuth } from '../auth/useAuth'
import { formatNumericDisplay } from '../i18n/format'
import { defaultDistrict, demoMarket, demoMarketUrl, districtGroups } from './districts'
import './presentation.css'

export function DistrictSelect({ value, onChange }: { value: string; onChange: (district: string) => void }) {
  const { t } = useTranslation()
  const id = useId()
  return <div className="presentation-field">
    <label htmlFor={id}>{t('presentation.district')}</label>
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
      {!value && <option value="" disabled>{t('presentation.chooseDistrict')}</option>}
      {districtGroups.map(([division, ...districts]) => <optgroup key={division} label={division}>
        {districts.map((district) => <option key={district} value={district} lang="bn">{district}</option>)}
      </optgroup>)}
    </select>
  </div>
}

export function DemoDataNotice({ joining = false }: { joining?: boolean }) {
  const { t } = useTranslation()
  return <p className="presentation-notice" role="note">{t(joining ? 'presentation.joinNotice' : 'presentation.sampleNotice')}</p>
}

export function LocalMarketPicker() {
  const { t, i18n } = useTranslation()
  const [district, setDistrict] = useState('')
  const { retail } = demoMarket(district)
  return <div className="presentation-local">
    <DistrictSelect value={district} onChange={setDistrict} />
    <div aria-live="polite">
      {district && <p><span lang="bn">{district}</span> · {t('presentation.sampleRetail', { price: formatNumericDisplay(retail, i18n.language) })}</p>}
    </div>
    <Link className="button button-light touch-target" to={demoMarketUrl(district)}>{t('pages.home.ctaButton')} <ArrowRight size={16} aria-hidden="true" /></Link>
  </div>
}

export function DemoMarketPage() {
  const { t, i18n } = useTranslation()
  const { isShowcase, showcaseRole } = useAuth()
  const [params, setParams] = useSearchParams()
  const market = demoMarket(params.get('district'))
  const [offer, setOffer] = useState('')
  const [comparison, setComparison] = useState('')
  const money = (value: number) => formatNumericDisplay(value, i18n.language)
  const prices = [
    { label: 'farm', price: market.farm },
    { label: 'wholesale', price: market.wholesale },
    { label: 'retail', price: market.retail },
  ]
  return <AppShell showSimulatedNotice={false}>
    <main className="container market-main presentation">
      {isShowcase && <div className="presentation-heading presentation-result">
        <strong>{t(showcaseRole === 'buyer' ? 'auth.buyerWelcome' : 'auth.demoWelcome')}</strong>
        <Link className="button button-primary button-small" to="/demo">{t('pages.home.demoCta')}</Link>
      </div>}
      <header className="presentation-heading">
        <div><h1>{t('presentation.marketTitle')}</h1><p>{t('presentation.marketIntro')}</p></div>
        <DistrictSelect value={market.district} onChange={(district) => {
          setParams({ demo: '1', district }, { replace: true })
          setComparison('')
        }} />
      </header>
      <DemoDataNotice />
      <section className="price-feature" aria-label={t('presentation.fairRange')}>
        <span className="metric-label">{t('presentation.fairRange')}</span>
        <div className="price-range" role="status">
          <span>৳{money(market.minimum)}–{money(market.maximum)}</span>
          <small>{t('presentation.perKg')}</small>
        </div>
        <span className="metric-date"><MapPin size={15} aria-hidden="true" /> <span lang="bn">{market.district}</span></span>
      </section>
      <dl className="presentation-metrics" aria-label={t('presentation.samplePrices')}>
        {prices.map(({ label, price }) => <div className="content-card" key={label}>
          <dt>{t(`presentation.${label}`)}</dt>
          <dd>৳{money(price)} <small>{t('presentation.perKg')}</small></dd>
        </div>)}
      </dl>
      <section className="content-card presentation-card">
        <h2>{t('presentation.compareTitle')}</h2>
        <form className="presentation-compare" onSubmit={(event) => {
          event.preventDefault()
          const amount = Number(offer)
          const position = amount < market.minimum ? 'below' : amount > market.maximum ? 'above' : 'within'
          setComparison(t(`presentation.${position}`, { price: money(amount) }))
        }}>
          <label className="presentation-field">{t('presentation.offer')}
            <input type="number" min="0.01" max="10000" step="0.01" value={offer} onChange={(event) => {
              setOffer(event.target.value)
              setComparison('')
            }} required />
          </label>
          <button className="button button-primary">{t('presentation.compare')}</button>
        </form>
        {comparison && <p className="presentation-result" role="status">{comparison}</p>}
      </section>
    </main>
  </AppShell>
}

export function DemoJoinPage() {
  const { t } = useTranslation()
  const [role, setRole] = useState<'farmer' | 'buyer'>('farmer')
  const [district, setDistrict] = useState(defaultDistrict)
  const [preview, setPreview] = useState(false)
  return <AppShell showSimulatedNotice={false}>
    <main className="container market-main presentation">
      <header className="presentation-heading">
        <div><h1>{t('presentation.joinTitle')}</h1><p>{t('presentation.joinIntro')}</p></div>
        <Link className="button button-outline" to="/login">{t('nav.login')}</Link>
        <Link className="button button-primary" to="/register">{t('auth.registerSubmit')}</Link>
      </header>
      <DemoDataNotice joining />
      <ol className="presentation-join-steps">
        <li className="content-card"><h2>{t('presentation.pickRole')}</h2>
          <div role="group" aria-label={t('presentation.pickRole')} className="presentation-options">
            {(['farmer', 'buyer'] as const).map((item) => <button key={item} type="button" className="button button-outline"
              aria-pressed={role === item} onClick={() => { setRole(item); setPreview(false) }}>{t(`roles.${item}`)}</button>)}
          </div>
        </li>
        <li className="content-card"><h2>{t('presentation.pickArea')}</h2>
          <DistrictSelect value={district} onChange={(value) => { setDistrict(value); setPreview(false) }} />
        </li>
        <li className="content-card"><h2>{t('presentation.openPreview')}</h2>
          <button className="button button-primary" onClick={() => setPreview(true)}><Sprout size={16} aria-hidden="true" />{t('presentation.previewButton')}</button>
        </li>
      </ol>
      {preview && <section className="content-card presentation-card" aria-live="polite">
        <h2>{t(`roles.${role}`)} · <span lang="bn">{district}</span></h2>
        <p>{t(`presentation.${role}Preview`)}</p>
        <div className="presentation-options">
          <Link className="button button-primary" to="/demo">{t('pages.home.demoCta')}</Link>
          <Link className="button button-outline" to={demoMarketUrl(district)}>{t('pages.home.ctaButton')}</Link>
        </div>
      </section>}
    </main>
  </AppShell>
}

const questions = ['fair', 'confirm', 'stock', 'privacy'] as const

export function DemoPublicTools() {
  const { t, i18n } = useTranslation()
  const [district, setDistrict] = useState(defaultDistrict)
  const [smallSample, setSmallSample] = useState(false)
  const [question, setQuestion] = useState<(typeof questions)[number]>('fair')
  const market = demoMarket(district)
  const money = (value: number) => formatNumericDisplay(value, i18n.language)
  return <div className="workspace-grid presentation-public">
    <section className="content-card presentation-card">
      <h2>{t('presentation.summaryTitle')}</h2>
      <DistrictSelect value={district} onChange={setDistrict} />
      <label className="presentation-checkbox">
        <input type="checkbox" checked={smallSample} onChange={(event) => setSmallSample(event.target.checked)} />{t('presentation.smallSample')}
      </label>
      <div aria-live="polite">
        {smallSample ? <p className="presentation-result">{t('presentation.threshold')}</p> : <>
          <dl className="presentation-summary">
            <div><dt>{t('presentation.farmAverage')}</dt><dd>৳{money(market.farm)} {t('presentation.perKg')}</dd></div>
            <div><dt>{t('presentation.retailAverage')}</dt><dd>৳{money(market.retail)} {t('presentation.perKg')}</dd></div>
            <div><dt>{t('presentation.transactions')}</dt><dd>{money(10)}–{money(19)}</dd></div>
          </dl>
          <p>{t('presentation.aggregateNotice')}</p>
        </>}
      </div>
    </section>
    <section className="content-card presentation-card" id="krishi-sohayok">
      <h2>{t('presentation.assistantTitle')}</h2>
      <p>{t('presentation.assistantIntro')}</p>
      <div className="presentation-questions" role="group" aria-label={t('presentation.assistantTitle')}>
        {questions.map((item) => <button key={item} type="button" className="button button-outline" aria-pressed={question === item}
          onClick={() => setQuestion(item)}>{t(`presentation.questions.${item}`)}</button>)}
      </div>
      <p className="presentation-result" role="status">{t(`presentation.answers.${question}`)}</p>
    </section>
  </div>
}
