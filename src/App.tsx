import { language, setLanguage, t } from './i18n'
import { apiBase, brand, loadBrand, communityEnabled } from './config/brand'
import type { components } from './api.generated'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Check,
  ChevronDown,
  CircleHelp,
  ClipboardCheck,
  Leaf,
  LogOut,
  MapPin,
  Menu,
  PackageCheck,
  ShieldCheck,
  Sprout,
  TrendingUp,
  Wheat,
  X,
} from 'lucide-react'
import './App.css'
import { PublicTools, StaffWorkspace, ParticipantTools } from './Workspaces'

import { Information, InformationLinks } from './Information'
import {sections} from './infoRoutes'
import {NextAction,Timeline} from './Progress'
import Voice from './Voice'
import { Connectivity } from './Connectivity'
import { ApiFailure, pending } from './offline'
import { api, changeAccount, accountId, signedIn } from './session'
import { Account, BuyerStatus } from './Account'
import Community from './Community'
import {dhakaDay,marketTime} from './marketTime'
const TODAY = dhakaDay()

type User = components['schemas']['UserResponse']
type Transaction = components['schemas']['SaleResponse']
type Buyer = components['schemas']['BuyerOption']
type Lot = {
  id: string
  transaction_id: string
  crop: string
  original_quantity_kg: string
  remaining_quantity_kg: string
  purpose: string | null
  storage_location: string | null
  expected_release_date: string | null
}
type PriceData = {
  minimum: string
  maximum: string
  crop: string
  district: string
  upazila: string
  updated_at?:string
  cachedAt?:string
  production_cost_per_kg: string
  methodology: string
  market_observations: { market: string; price_per_kg: string; source: string; simulated: boolean }[]
  source_label: string
  simulated: boolean
}

function App() {
  const queryClient = useQueryClient()
  const [locale, updateLocale] = useState(language)
  function chooseLanguage(next: 'bn' | 'en') {
    setLanguage(next)
    updateLocale(next)
  }
  const config = useQuery({ queryKey: ['public-config'], queryFn: loadBrand, retry: false, staleTime: 30000 })
  useEffect(() => {
    document.documentElement.lang = locale
    document.title = brand.name_bn + ' · ' + brand.name_en
  }, [locale, config.dataUpdatedAt])
  function toggleLanguage() {
    chooseLanguage(locale === 'bn' ? 'en' : 'bn')
  }
  return (
    <BrowserRouter>
      <Connectivity/>
      <div className="platform-tools"><div className="site-tools">
        {config.data && <strong role="status">{t('footer.demo')}</strong>}
        <button type="button" lang={locale === 'bn' ? 'en' : 'bn'} onClick={toggleLanguage}>{t('nav.language')}</button>
      </div><Voice/></div>
      <Routes>
        <Route path="/" element={!navigator.onLine ? <Navigate to="/market" replace/> : location.search.includes("launch=1") && signedIn() ? <Navigate to="/app" replace/> : <HomePage />} />
        {sections.map(s=><Route key={s} path={'/'+s} element={<><SiteHeader/><Information/><SiteFooter/></>}/>)}
        <Route path="/community" element={<><SiteHeader/><Community/><SiteFooter/></>} />
        <Route path="/market" element={<MarketPage />} />
        <Route path="/login" element={<AuthPage mode="login" chooseLanguage={chooseLanguage} />} />
        <Route path="/register" element={<AuthPage mode="register" chooseLanguage={chooseLanguage} />} />
        <Route
          path="/app"
          element={<DashboardPage onSignOut={() => {
            changeAccount()
            queryClient.clear()
          }} />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

function Brand({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link className={`brand${inverse ? ' brand-inverse' : ''}`} to="/" title={t('nav.home')}>
      <span className="brand-mark"><Sprout size={21} strokeWidth={2.2} /></span>
      <span>{t('nav.bengali')} <span className="brand-latin" lang="en">{t('nav.english')}</span></span>
    </Link>
  )
}

function SiteHeader() {
  const cache = useQueryClient()
  const signedIn = Boolean(cache.getQueryData(['me'])) || sessionStorage.getItem('dashboard-link') === 'yes'
  const [menuOpen, setMenuOpen] = useState(false)
  return (
    <header className="site-header">
      <div className="container header-inner">
        <Brand />
        <button className="mobile-menu" onClick={() => setMenuOpen(!menuOpen)} aria-label={t('nav.menu')}>
          {menuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
        <nav className={`main-nav${menuOpen ? ' nav-open' : ''}`}>
          <Link to="/market">{t('nav.prices')} <span>{t('nav.product')}</span></Link>
          <Link to="/process">{t('nav.process')}</Link>
          {communityEnabled && <Link to="/community">{t('nav.community')}</Link>}
          <a href="/#radar">{t('nav.radar')}</a>
          {signedIn ? <Link className="button button-primary button-small" to="/app">{t('account.dashboard')}</Link> : <>
          <Link className="nav-login" to="/login">{t('nav.login')}</Link>
          <Link className="button button-primary button-small" to="/register">{t('nav.start')} <ArrowRight size={15} /></Link></>}
        </nav>
      </div>
    </header>
  )
}

function HomePage() {
  return (
    <div className="home-page">
      <SiteHeader />
      <main>
        <section className="hero-section">
          <div className="container hero-layout">
            <div className="hero-copy">
              <div className="eyebrow"><span className="eyebrow-dot" /> {t('home.intro')}</div>
              <h1>{t('home.title')}<br /><span>{t('home.subtitle')}</span></h1>
              <p className="hero-description">
                {t('home.description')}
              </p>
              <div className="hero-actions">
                <Link className="button button-primary" to="/market">{t('home.view')} <ArrowRight size={17} /></Link>
                <Link className="button button-quiet" to="/register">{t('home.join')}</Link>
              </div>
              <div className="hero-note"><ShieldCheck size={16} /> {t('home.privacy')}</div>
            </div>
            <div className="hero-visual" role="img" aria-label={t('home.artwork')}>
              <div className="visual-orbit orbit-one" />
              <div className="visual-orbit orbit-two" />
              <div className="sun-disc" />
              <div className="field field-back" />
              <div className="field field-front" />
              <div className="visual-stem stem-one" /><div className="visual-stem stem-two" /><div className="visual-stem stem-three" />
              <div className="floating-price">
                <span className="floating-icon"><TrendingUp size={17} /></span>
                <span><small>{t('home.band')}</small><strong>{t('home.basis')}</strong></span>
                <span className="price-trend"><ArrowUpRight size={16} /></span>
              </div>
              <div className="visual-caption"><MapPin size={14} /> {t('home.pilot')}</div>
            </div>
          </div>
          <div className="hero-bottom container">
            <span>{t('home.mission')}</span>
            <div><span className="bottom-seed"><Leaf size={15} /></span> <b>{t('home.region')}</b><i /> {t('home.crop')}</div>
          </div>
        </section>

        <section className="trust-strip">
          <div className="container trust-inner">
            <span>{t('home.trust')}</span>
            <div><ShieldCheck size={17} /> {t('home.verified')}</div>
            <div><TrendingUp size={17} /> {t('home.transparent')}</div>
            <div><PackageCheck size={17} /> {t('home.stock')}</div>
          </div>
        </section>

        <section className="section section-how" id="how-it-works">
          <div className="container">
            <div className="section-heading">
              <span className="eyebrow plain">{t('home.steps')}</span>
              <h2>{t('home.flow')}<br /><span>{t('home.outcome')}</span></h2>
              <p>{t('home.people')}</p>
            </div>
            <div className="steps-grid">
              <article className="step-card">
                <span className="step-number">01</span><span className="step-icon"><Wheat size={21} /></span>
                <h3>{t('home.priceStep')}</h3><p>{t('home.priceBody')}</p>
              </article>
              <article className="step-card">
                <span className="step-number">02</span><span className="step-icon"><ClipboardCheck size={21} /></span>
                <h3>{t('home.confirmStep')}</h3><p>{t('home.confirmBody')}</p>
              </article>
              <article className="step-card" id="radar">
                <span className="step-number">03</span><span className="step-icon"><ShieldCheck size={21} /></span>
                <h3>{t('home.reviewStep')}</h3><p>{t('home.reviewBody')}</p>
              </article>
            </div>
          </div>
        </section>

        <section className="cta-section">
          <div className="container cta-panel">
            <div><span className="eyebrow plain">{t('home.close')}</span><h2>{t('home.local')}<br />{t('home.area')}</h2></div>
            <Link to="/market" className="button button-light">{t('home.link')} <ArrowRight size={16} /></Link>
            <span className="cta-leaf"><Leaf size={74} /></span>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}

function money(value:string) {
  return Number(value).toLocaleString(language()+'-BD',{minimumFractionDigits:2,maximumFractionDigits:2})
}

function marketText(label:string) {
  if (language() !== 'bn') return label
  switch (label) {
    case 'Faridpur Sadar': return t('market.sadar')
    case 'Nagarkanda': return t('market.nagarkanda')
    case 'Boalmari': return t('market.boalmari')
    case 'Faridpur Demo Market': return t('market.demoFaridpur')
    case 'Sadar Demo Market': return t('market.demoSadar')
    case 'Simulated development example': return t('market.sample')
    case 'Simulated development example; not verified market or government data': return t('market.sampleSource')
    default: return label
  }
}

function MarketPage() {
  const [upazila, setUpazila] = useState(()=>{
    const saved=localStorage.getItem('last-price-area')
    return saved && ['Boalmari','Nagarkanda'].includes(saved)?saved:'Faridpur Sadar'
  })
  const price = useQuery({
    queryKey: ['fair-range', upazila],
    queryFn: () => api<PriceData>(`/prices/fair-range?district=Faridpur&upazila=${encodeURIComponent(upazila)}&crop=onion`),
  })
  useEffect(()=>{
    if(price.data&&!price.data.cachedAt){
      sessionStorage.setItem('price-viewed',dhakaDay())
      localStorage.setItem('last-price-area',upazila)
    }
  },[price.data,upazila])
  return (
    <div className="app-shell">
      <SiteHeader />
      <main className="container market-main">
        <div className="page-kicker"><span className="eyebrow plain">{t('market.info')}</span><span className="fresh-dot" /> {t('market.latest')}</div>
        <div className="market-heading"><div><h1>{t('market.title')}</h1><p>{t('market.disclaimer')}</p></div>
          <label className="location-select"><MapPin size={16} /><select aria-label={t('market.select')} value={upazila} onChange={(event) => setUpazila(event.target.value)}><option value="Faridpur Sadar">{t('market.sadar')}</option><option value="Boalmari">{t('market.boalmari')}</option><option value="Nagarkanda">{t('market.nagarkanda')}</option></select><ChevronDown size={15} /></label>
        </div>
        {price.isPending && <div className="state-card price-loading">{t('market.loading')}</div>}
        {price.isError && <div className="state-card error-state"><CircleHelp size={22} /><div><strong>{t('market.missing')}</strong><p>{price.error.message}{t('market.retry')}</p><button className="button button-outline" onClick={() => void price.refetch()}>{t('market.refresh')}</button></div></div>}
        {price.data && <>
          {price.data.simulated && <div className="simulation-banner"><span>{t('market.demo')}</span> {t('market.example')}</div>}
          <section className="price-feature">
            <div className="price-feature-top"><span className="metric-label">{t('market.band')}</span><span className="metric-date"><MapPin size={13} /> {marketText(price.data.upazila)}{price.data.district === 'Faridpur' ? ' '+t('dashboard.district') : ', '+price.data.district}</span></div>
            <div className="price-range"><span>৳{money(price.data.minimum)}</span><i>—</i><span>৳{money(price.data.maximum)}</span></div>
            {(price.data.cachedAt||price.data.updated_at)&&<p>{price.data.cachedAt?t('offline.cached'):t('offline.updated')} {marketTime((price.data.cachedAt||price.data.updated_at)!).toLocaleString(language()+'-BD',{timeZone:'Asia/Dhaka',dateStyle:'medium',timeStyle:'short'})}</p>}
            <div className="price-feature-foot"><span><ShieldCheck size={15} /> {t('market.basis')}</span><span>{t('market.source')} {marketText(price.data.source_label)}</span></div>
          </section>
          <div className="market-grid">
            <section className="content-card">
              <div className="card-title-row"><div><h2>{t('market.observations')}</h2><p>{t('market.recent')}</p></div><TrendingUp size={19} /></div>
              {price.data.market_observations.length ? <div className="observation-list">{price.data.market_observations.map((item, index) => <div className="observation" key={`${item.market}-${index}`}><span className="market-avatar"><MapPin size={16} /></span><span className="observation-name"><strong>{marketText(item.market)}</strong><small>{marketText(item.source)}{item.simulated ? ' '+ t('market.simulated') : ''}</small></span><b>৳{money(item.price_per_kg)}<small>{t('market.perKg')}</small></b></div>)}</div> : <p className="empty-note">{t('market.empty')}</p>}
            </section>
            <section className="content-card methodology-card"><span className="method-icon"><CircleHelp size={20} /></span><h2>{t('market.how')}</h2><p>{language() === 'bn' ? t('market.formula') : price.data.methodology}</p><div className="cost-line"><span>{t('market.cost')}</span><strong>৳{money(price.data.production_cost_per_kg)}{t('market.unit')}</strong></div><div className="notice-note">{t('market.method')}</div></section>
          </div>
        </>}
        <PublicTools api={api} />
        <Link className="back-link" to="/"><ArrowDownRight size={15} /> {t('market.about')}</Link>
      </main>
      <SiteFooter />
    </div>
  )
}

const localShowcase = typeof document !== 'undefined' && apiBase === '/api/v1' &&
  !!document.querySelector('meta[name="local-showcase"][content="enabled"]')

function AuthPage({ mode, chooseLanguage }: { mode: 'login' | 'register'; chooseLanguage: (value: 'bn' | 'en') => void }) {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const cache = useQueryClient()
  const isRegister = mode === 'register'
  const [showcase, setShowcase] = useState(localShowcase)
  const [sampleName] = useState(() => 'demo-' + Math.floor(10000 + Math.random() * 90000))
  const [verifying, setVerifying] = useState(false)
  const [verifyPhone,setVerifyPhone] = useState('')
  const [recovery,setRecovery] = useState(false)
  const [otpMessage,setOtpMessage] = useState('')
  async function otpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    try {
      await api(recovery ? '/auth/password-reset/confirm' : '/auth/phone-verification/confirm',{method:'POST',body:JSON.stringify(values)})
      setVerifying(false);setVerifyPhone('');setRecovery(false);setOtpMessage(t('auth.complete'));navigate('/login')
    } catch(e) {setOtpMessage(String(e))}
  }
  async function requestCode(phone:string) {
    try {await api(recovery ? '/auth/password-reset/request' : '/auth/phone-verification/request',{method:'POST',body:JSON.stringify({phone})});setOtpMessage(t('auth.requested'))} catch(e){setOtpMessage(String(e))}
  }
  const mutation = useMutation({
    mutationFn: (values: Record<string, string>) => api<{ access_token?: string; user?: User; verification_required?: boolean; phone?: string }>(showcase ? '/auth/showcase' : `/auth/${mode}`, {
      method: 'POST',
      body: JSON.stringify(values),
    }),
    onSuccess: (result) => {
      if (result.verification_required) {setVerifying(true);setVerifyPhone(result.phone || '');return}
      if (!result.access_token) {setError(t('auth.token'));return}
      if (result.user?.language === 'bn' || result.user?.language === 'en') chooseLanguage(result.user.language)
      cache.clear()
      changeAccount(result.access_token, result.user?.id)
      setError('')
      navigate('/app')
    },
    onError: (reason) => setError(showcase && reason instanceof ApiFailure && reason.status === 409
      ? t('auth.roleConflict') : reason.message),
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    if (showcase && (!String(formData.get('username') ?? '').trim() || formData.get('password') !== '123456')) {
      setError(t('auth.quickError'))
      return
    }
    setError('')
    mutation.mutate(Object.fromEntries(formData.entries()) as Record<string, string>)
  }
  return (
    <div className="auth-page">
      <div className="auth-brand"><Brand /><Link to="/">{t('auth.home')}</Link></div>
      <div className="auth-card">
        <span className="auth-icon"><Sprout size={22} /></span>
        <span className="eyebrow plain">{showcase ? t('auth.showcase') : isRegister ? t('auth.new') : t('auth.account')}</span>
        <h1>{isRegister ? t('auth.join') : t('auth.welcome')}</h1>
        <p>{showcase
          ? (isRegister ? t('auth.quickRegister') : t('auth.quickLogin'))
          : (isRegister ? t('auth.registerHint') : t('auth.loginHint'))}</p>
        {verifying || recovery ? <form className="form-stack" onSubmit={otpSubmit}><label>{t('auth.phone')}<input name="phone" value={verifyPhone} onChange={e=>setVerifyPhone(e.target.value)} required /></label><button type="button" className="button button-outline" disabled={!verifyPhone} onClick={()=>void requestCode(verifyPhone)}>{t('auth.request')}</button><label>{t('auth.otp')}<input name="code" inputMode="numeric" pattern="[0-9]{6}" required autoComplete="one-time-code"/></label>{recovery&&<label>{t('auth.newPassword')}<input name="new_password" type="password" minLength={10} required/></label>}<button className="button button-primary">{t('auth.confirm')}</button><button type="button" className="button button-outline" onClick={()=>{setVerifyPhone("");setVerifying(false);setRecovery(false);setOtpMessage("")}}>{t('auth.back')}</button></form> : <form className="form-stack" onSubmit={submit}>
          {showcase ? <fieldset className="showcase-fields" key={mode}>
            <label>{t('auth.username')}<input name="username" required maxLength={40} autoComplete="off" defaultValue={isRegister ? sampleName : '123456'} /></label>
            <label>{t('auth.password')}<input name="password" type="password" required autoComplete="off" defaultValue="123456" /></label>
            <input name="language" type="hidden" value={language()} />
          </fieldset> : <>
          {isRegister && <label>{t('auth.name')}<input name="name" required minLength={2} maxLength={120} placeholder={t('auth.nameHint')} /></label>}
          <label>{t('auth.mobile')}<input name="phone" required minLength={7} maxLength={254} placeholder={t('auth.example')} autoComplete="username" /></label>
          <label>{t('auth.password')}<input name="password" type="password" required minLength={isRegister ? 10 : 1} maxLength={128} placeholder={isRegister ? t('auth.length') : t('auth.passwordHint')} autoComplete={isRegister ? 'new-password' : 'current-password'} /></label>
          {isRegister && <><input name="language" type="hidden" value={language()} />
          <label>{t('sale.district')}<input name="district_id" required minLength={2} maxLength={60} defaultValue="Faridpur" /></label></>}
          </>}
          {isRegister && <label>{t('auth.role')}<select name="role" required defaultValue="farmer"><option value="farmer">{t('auth.farmer')}</option><option value="buyer">{t('auth.buyer')}</option><option value="consumer">{t('auth.consumer')}</option></select></label>}
          {!showcase && !isRegister && <details className="staff-code"><summary>{t('auth.staff')}</summary>
            <label>{t('auth.factor')}<input name="second_factor" autoComplete="one-time-code" maxLength={32}/></label>
          </details>}
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="button button-primary button-full" disabled={mutation.isPending}>{mutation.isPending ? t('auth.wait') : isRegister ? t('auth.create') : t('auth.signIn')} <ArrowRight size={16} /></button>
        </form>}
        {otpMessage&&<p role="status">{otpMessage}</p>}
        {!showcase&&!isRegister&&!recovery&&!verifying&&<div className="auth-switch"><button className="button button-outline button-small" onClick={()=>setRecovery(true)}>{t('auth.forgot')}</button><button className="button button-outline button-small" onClick={()=>{setVerifying(true);setVerifyPhone("")}}>{t('auth.verify')}</button></div>}
        <div className="auth-switch">{isRegister ? t('auth.existing') : t('auth.first')} <Link to={isRegister ? '/login' : '/register'}>{isRegister ? t('auth.signIn') : t('auth.open')}</Link></div>
        {localShowcase && !verifying && !recovery && <div className="auth-switch">
          <button className="button button-outline button-small" disabled={mutation.isPending} onClick={() => {
            setShowcase(!showcase)
            setError('')
            setOtpMessage('')
          }}>{showcase ? t('auth.otherLogin') : t('auth.useDemo')}</button>
        </div>}
        <div className="auth-disclaimer"><ShieldCheck size={15} /> {showcase ? t('auth.temporary') : t('auth.sms')}</div>
      </div>
    </div>
  )
}

function DashboardPage({ onSignOut }: { onSignOut: () => void }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const user = useQuery({ queryKey: ['me'], queryFn: () => api<User>('/users/me'), retry: false })
  const profile = useQuery({queryKey:['profile'], queryFn:() => api<{district_id?:string}>('/me'), enabled: !!user.data})
  const district = profile.data?.district_id
  const transactions = useQuery({ refetchInterval:30000, queryKey: ['transactions'], queryFn: () => api<Transaction[]>('/transactions'), enabled: Boolean(user.data && !['authority', 'consumer'].includes(user.data.role)) })
  const buyers = useQuery({ queryKey: ['buyers'], queryFn: () => api<Buyer[]>('/buyers'), enabled: user.data?.role === 'farmer' })
  const lots = useQuery({ refetchInterval:30000, queryKey: ['lots'], queryFn: () => api<Lot[]>('/inventory/lots'), enabled: user.data?.role === 'buyer' })
  const [notice, setNotice] = useState('')
  const leave = () => { onSignOut(); navigate('/') }
  async function logout() {
    if ((await pending(accountId()).catch(()=>[])).length && !confirm(t('offline.warn'))) return
    try { await api('/auth/logout', {method:'POST'}); leave() }
    catch (error) { setNotice(error instanceof Error ? error.message : t('dashboard.failed')) }
  }
  if (user.isPending) return <div className="state-card dashboard-loading">{t('dashboard.checking')}</div>
  if (user.isError) return <Navigate to="/login" replace />
  const reload = async () => { await queryClient.invalidateQueries() }
  async function respond(id: string, confirm: boolean) {
    const reason = confirm ? undefined : window.prompt(t('dashboard.reason'))
    if (!confirm && !reason?.trim()) return
    try {
      await api(`/lots/${id}/confirm`, { method: 'POST', body: JSON.stringify({ confirm, reason }) })
      setNotice(confirm ? t('dashboard.confirmed') : t('dashboard.disputed'))
      await reload()
    } catch (error) { setNotice(error instanceof Error ? error.message : t('dashboard.failed')) }
  }
  return (
    <div className="dashboard-page">
      <header className="dash-header"><div className="container dash-header-inner"><Brand /><div className="dash-user"><span className="user-avatar">{user.data.name.slice(0, 1)}</span><span><strong>{user.data.name}</strong><small>{user.data.role === 'farmer' ? t('auth.farmer') : user.data.role === 'buyer' ? t('dashboard.buyer') : user.data.role === 'consumer' ? t('auth.consumer') : user.data.role}</small></span><button className="icon-button" onClick={logout} title={t('dashboard.logout')}><LogOut size={18} /></button></div></div></header>
      <main className="container dashboard-main">
        <div className="welcome-row"><div><span className="eyebrow plain">{user.data.role === 'farmer' ? t('dashboard.farmerHome') : user.data.role === 'buyer' ? t('dashboard.buyerHome') : (user.data.role === 'consumer' ? t('auth.consumer') : user.data.role) + ' '+ t('dashboard.portal')} {district === 'Faridpur' ? t('dashboard.district') : district ? '· '+district : ''}</span><h1>{t('dashboard.welcome')} {user.data.name.split(' ')[0]} <span>👋</span></h1><p>{t('dashboard.summary')}</p></div><Link to="/market" className="button button-outline">{t('dashboard.price')} <ArrowUpRight size={15} /></Link></div>
        {notice && <div className="notice-banner" role="status"><Check size={17} />{notice}<button onClick={() => setNotice('')} aria-label={t('dashboard.dismiss')}><X size={16} /></button></div>}
        {communityEnabled && <Link className="button button-outline community-link" to="/community">{t('nav.community')}</Link>}
        <NextAction/>
        <Account role={user.data.role} leave={leave} />
        {user.data.role !== 'consumer' && <section className="dash-metrics">
          <div className="dash-metric"><span className="dash-metric-icon green"><ClipboardCheck size={19} /></span><div><small>{t('dashboard.total')}</small><strong>{transactions.data?.length ?? '—'}</strong></div><span className="metric-note">{t('dashboard.records')}</span></div>
          <div className="dash-metric"><span className="dash-metric-icon amber"><Bell size={19} /></span><div><small>{t('dashboard.pending')}</small><strong>{transactions.data?.filter((item) => item.status === 'pending').length ?? '—'}</strong></div><span className="metric-note">{t('dashboard.waiting')}</span></div>
          <div className="dash-metric"><span className="dash-metric-icon blue"><PackageCheck size={19} /></span><div><small>{t('dashboard.lots')}</small><strong>{lots.data?.length ?? (user.data.role === 'farmer' ? '—' : '0')}</strong></div><span className="metric-note">{t('dashboard.after')}</span></div>
        </section>}
        {user.data.role === 'consumer' ? <PublicTools api={api} /> : user.data.role === 'farmer' ? <FarmerWorkspace buyers={buyers.data ?? []} transactions={transactions.data ?? []} onDone={reload} onError={setNotice} /> :
          user.data.role === 'buyer' && user.data.buyer_status !== 'approved' ? <BuyerStatus status={user.data.buyer_status} /> :
          user.data.role === 'buyer' ? <BuyerWorkspace transactions={transactions.data ?? []} lots={lots.data ?? []} onRespond={respond} onDone={reload} onError={setNotice} /> :
            <StaffWorkspace api={api} role={user.data.role} />}
        {(user.data.role === "farmer" || user.data.role === "buyer") && <ParticipantTools api={api} />}
      </main>
    </div>
  )
}

function FarmerWorkspace({ buyers, transactions, onDone, onError }: { buyers: Buyer[]; transactions: Transaction[]; onDone: () => Promise<void>; onError: (message: string) => void }) {
  const form = useRef<HTMLFormElement>(null)
  const mutation = useMutation({
    networkMode:'always',
    mutationFn: (values: Record<string, string>) => api<{queued?:boolean}>('/sales', { method: 'POST', body: JSON.stringify(values) }),
    onSuccess: async result => { form.current?.reset(); onError(result.queued?t('offline.queued'):t('sale.sent')); if(!result.queued)await onDone() },
    onError: (error) => onError(error instanceof Error ? error.message : t('sale.failure')),
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>
    mutation.mutate(values)
    // Keep the entered values until the server acknowledges the sale.
  }
  return <div className="workspace-grid">
    <section className="content-card">
      <div className="card-title-row"><div><h2>{t('sale.title')}</h2><p>{t('sale.hint')}</p></div><span className="card-title-icon"><Wheat size={19} /></span></div>
      {!buyers.length && <div className="inline-warning">{t('sale.noBuyer')}</div>}
      <button className="button button-outline guided-sale" onClick={()=>window.dispatchEvent(new Event('start-sale'))}>{language()==='bn'?'ধাপে ধাপে বিক্রি লিখুন':'Guided sale'}</button>
      <form ref={form} className="form-stack compact-form" onSubmit={submit}>
        <label>{t('dashboard.buyer')}<select name="buyer_id" required defaultValue=""><option value="" disabled>{t('sale.choose')}</option>{buyers.map((buyer) => <option value={buyer.id} key={buyer.id}>{buyer.name}</option>)}</select></label>
        <div className="form-row"><label>{t('sale.quantity')}<input name="quantity_kg" type="number" step="0.001" min="0.001" required /></label><label>{t('sale.price')}<input name="price_per_kg" type="number" step="0.01" min="0.01" required /></label></div>
        <div className="form-row"><label>{t('sale.district')}<input name="district" defaultValue="Faridpur" required /></label><label>{t('sale.upazila')}<input name="upazila" defaultValue="Faridpur Sadar" required /></label></div>
        <label>{t('sale.date')}<input name="sale_date" type="date" defaultValue={TODAY} required /></label>
        <button className="button button-primary button-full" disabled={!buyers.length || mutation.isPending}>{t('sale.submit')} <ArrowRight size={16} /></button>
      </form>
    </section>
    <TransactionList transactions={transactions} />
  </div>
}

function BuyerWorkspace({ transactions, lots, onRespond, onDone, onError }: { transactions: Transaction[]; lots: Lot[]; onRespond: (id: string, confirm: boolean) => void; onDone: () => Promise<void>; onError: (message: string) => void }) {
  return <div className="buyer-sections">
    <section className="content-card">
      <div className="card-title-row"><div><h2>{t('buyer.review')}</h2><p>{t('buyer.check')}</p></div><span className="card-title-icon"><ClipboardCheck size={19} /></span></div>
      <div className="confirm-list">{transactions.filter((item) => item.status === 'pending').map((item) => <div className="confirm-card" id={'confirm_sale-'+item.id} key={item.id}><div className="confirm-info"><span className="crop-icon"><Wheat size={19} /></span><div><strong>{Number(item.quantity_kg).toLocaleString(language() + '-BD')} {t('buyer.kg')} {item.crop === 'onion' ? t('buyer.onion') : item.crop}</strong><small>৳{money(item.price_per_kg)}{t('buyer.rate')} {item.upazila}, {item.district}</small></div></div><div className="confirm-actions"><button className="button button-outline button-small" onClick={() => onRespond(item.id, false)}>{t('buyer.dispute')}</button><button className="button button-primary button-small" onClick={() => onRespond(item.id, true)}><Check size={15} /> {t('buyer.confirm')}</button></div></div>)}
      {!transactions.some((item) => item.status === 'pending') && <p className="empty-note">{t('buyer.empty')}</p>}</div>
    </section>
    <section className="content-card">
      <div className="card-title-row"><div><h2>{t('lot.stock')}</h2><p>{t('lot.track')}</p></div><span className="card-title-icon"><PackageCheck size={19} /></span></div>
      {!lots.length && <p className="empty-note">{t('lot.noLots')}</p>}
      <div className="lot-list">{lots.map((lot) => <LotCard key={lot.id} lot={lot} onDone={onDone} onError={onError} />)}</div>
    </section>
    <TransactionList transactions={transactions} />
  </div>
}

function LotCard({ lot, onDone, onError }: { lot: Lot; onDone: () => Promise<void>; onError: (message: string) => void }) {
  const [amount, setAmount] = useState('')
  const [purpose, setPurpose] = useState('storage')
  const [location, setLocation] = useState('')
  const [date, setDate] = useState('')
  async function declare(event: FormEvent) {
    event.preventDefault()
    try {
      await api(`/lots/${lot.id}/declare`, { method: 'POST', body: JSON.stringify({ purpose, storage_location: location, expected_release_date: date }) })
      onError(t('lot.declared'))
      await onDone()
    } catch (error) { onError(error instanceof Error ? error.message : t('lot.declareFailure')) }
  }
  async function release() {
    try {
      await api(`/inventory/lots/${lot.id}/movements`, { method: 'POST', body: JSON.stringify({ movement_type: 'release', quantity_kg: amount }) })
      setAmount('')
      onError(t('lot.released'))
      await onDone()
    } catch (error) { onError(error instanceof Error ? error.message : t('lot.releaseFailure')) }
  }
  return <article className="lot-card" id={(lot.purpose?'review_stock-':'declare_stock-')+lot.id}><div className="lot-top"><span className="crop-icon"><PackageCheck size={18} /></span><div><strong>{t('dashboard.lots')}</strong><small>{lot.id.slice(0, 8)}… · {lot.crop}</small></div><span className="lot-quantity">{Number(lot.remaining_quantity_kg).toLocaleString(language() + '-BD')} {t('buyer.kg')}</span></div>
    {!lot.purpose ? <form className="declaration-form" onSubmit={declare}><strong>{t('lot.required')}</strong><div className="form-row"><label>{t('lot.purpose')}<select value={purpose} onChange={(event) => setPurpose(event.target.value)}><option value="storage">{t('lot.storage')}</option><option value="resale">{t('lot.resale')}</option><option value="wholesale">{t('lot.wholesale')}</option><option value="processing">{t('lot.processing')}</option><option value="other">{t('lot.other')}</option></select></label><label>{t('lot.date')}<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required min={TODAY} /></label></div><label>{t('lot.location')}<input value={location} onChange={(event) => setLocation(event.target.value)} required minLength={2} /></label><button className="button button-primary button-small">{t('lot.save')} <ArrowRight size={14} /></button></form>
      : <div className="lot-declared"><span><Check size={14} /> {lot.purpose} · {lot.storage_location}</span><small>{t('lot.expected')} {lot.expected_release_date?.slice(0, 10)}</small><div className="release-row"><input type="number" min="0.001" max={lot.remaining_quantity_kg} step="0.001" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder={t('lot.amount')} /><button className="button button-outline button-small" disabled={!amount} onClick={release}>{t('lot.release')}</button></div></div>}
  </article>
}

function TransactionList({ transactions }: { transactions: Transaction[] }) {
  const statusLabel: Record<string, string> = { pending: t('history.pending'), confirmed: t('history.confirmed'), disputed: t('history.disputed'), unconfirmed: t('history.unconfirmed') }
  return <section className="content-card transaction-card"><div className="card-title-row"><div><h2>{t('history.recent')}</h2><p>{t('history.activity')}</p></div><span className="card-title-icon"><ClipboardCheck size={19} /></span></div>
    {!transactions.length ? <p className="empty-note">{t('history.none')}</p> : <div className="table-scroll"><table><thead><tr><th>{t('history.crop')}</th><th>{t('history.quantity')}</th><th>{t('history.price')}</th><th>{t('history.status')}</th></tr></thead><tbody>{transactions.map((item) => <tr key={item.id} id={'nudge_buyer-'+item.id}><td><strong>{item.crop === 'onion' ? t('buyer.onion') : item.crop}</strong><small>{new Date(item.sale_date).toLocaleDateString(language() + '-BD', { timeZone: 'Asia/Dhaka' })}</small></td><td>{Number(item.quantity_kg).toLocaleString(language() + '-BD')} {t('buyer.kg')}</td><td>৳{money(item.price_per_kg)}</td><td><span className={`status-pill status-${item.status}`}>{statusLabel[item.status] ?? item.status}</span><Timeline id={item.id}/></td></tr>)}</tbody></table></div>}
  </section>
}

function SiteFooter() {
  return <footer className="site-footer"><InformationLinks/><div className="container footer-inner"><Brand inverse /><span>{t('footer.tagline')}</span>{brand.support_email && <a href={'mailto:' + brand.support_email}>{brand.support_email}</a>}<span>{t('footer.copyright')}</span></div></footer>
}

function Root() {
  return <App />
}

export default function AppRoot() {
  return <Root />
}
