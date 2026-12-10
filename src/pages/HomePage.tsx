import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  ClipboardCheck,
  Leaf,
  MapPin,
  PackageCheck,
  ShieldCheck,
  TrendingUp,
  Wheat,
} from 'lucide-react'
import { AppShell } from '../layout/AppShell'

export function HomePage() {
  const { t } = useTranslation()

  return (
    <AppShell>
      <main>
        <section className="hero-section">
          <div className="container hero-layout">
            <div className="hero-copy">
              <div className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" /> {t('pages.home.eyebrow')}
              </div>
              <h1>
                {t('pages.home.heroTitleLine1')}
                <br />
                <span>{t('pages.home.heroTitleLine2')}</span>
              </h1>
              <p className="hero-description">{t('pages.home.heroDescription')}</p>
              <div className="hero-actions">
                <Link className="button button-primary touch-target" to="/farmer/price">
                  {t('pages.home.primaryCta')} <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <Link className="button button-quiet touch-target" to="/onboarding">
                  {t('pages.home.secondaryCta')}
                </Link>
              </div>
              <div className="hero-note">
                <ShieldCheck size={16} aria-hidden="true" /> {t('pages.home.heroNote')}
              </div>
            </div>
            <div className="hero-visual" aria-label={t('pages.home.visualAria')}>
              <div className="visual-orbit orbit-one" aria-hidden="true" />
              <div className="visual-orbit orbit-two" aria-hidden="true" />
              <div className="sun-disc" aria-hidden="true" />
              <div className="field field-back" aria-hidden="true" />
              <div className="field field-front" aria-hidden="true" />
              <div className="visual-stem stem-one" aria-hidden="true" />
              <div className="visual-stem stem-two" aria-hidden="true" />
              <div className="visual-stem stem-three" aria-hidden="true" />
              <div className="floating-price">
                <span className="floating-icon" aria-hidden="true">
                  <TrendingUp size={17} />
                </span>
                <span>
                  <small>{t('pages.home.floatingLabel')}</small>
                  <strong>{t('pages.home.floatingValue')}</strong>
                </span>
                <span className="price-trend" aria-hidden="true">
                  <ArrowUpRight size={16} />
                </span>
              </div>
              <div className="visual-caption">
                <MapPin size={14} aria-hidden="true" /> {t('pages.home.visualCaption')}
              </div>
            </div>
          </div>
          <div className="hero-bottom container">
            <span>{t('pages.home.heroBottomLeft')}</span>
            <div>
              <span className="bottom-seed" aria-hidden="true">
                <Leaf size={15} />
              </span>{' '}
              <b>{t('pages.home.heroBottomPilot')}</b>
              <i aria-hidden="true" /> {t('pages.home.heroBottomCrop')}
            </div>
          </div>
        </section>

        <section className="trust-strip">
          <div className="container trust-inner">
            <span>{t('pages.home.trustTitle')}</span>
            <div>
              <ShieldCheck size={17} aria-hidden="true" /> {t('pages.home.trust1')}
            </div>
            <div>
              <TrendingUp size={17} aria-hidden="true" /> {t('pages.home.trust2')}
            </div>
            <div>
              <PackageCheck size={17} aria-hidden="true" /> {t('pages.home.trust3')}
            </div>
          </div>
        </section>

        <section className="section section-how" id="how-it-works">
          <div className="container">
            <div className="section-heading">
              <span className="eyebrow plain">{t('pages.home.howEyebrow')}</span>
              <h2>
                {t('pages.home.howTitleLine1')}
                <br />
                <span>{t('pages.home.howTitleLine2')}</span>
              </h2>
              <p>{t('pages.home.howSubtitle')}</p>
            </div>
            <div className="steps-grid">
              <article className="step-card">
                <span className="step-number">01</span>
                <span className="step-icon" aria-hidden="true">
                  <Wheat size={21} />
                </span>
                <h3>{t('pages.home.step1Title')}</h3>
                <p>{t('pages.home.step1Body')}</p>
              </article>
              <article className="step-card">
                <span className="step-number">02</span>
                <span className="step-icon" aria-hidden="true">
                  <ClipboardCheck size={21} />
                </span>
                <h3>{t('pages.home.step2Title')}</h3>
                <p>{t('pages.home.step2Body')}</p>
              </article>
              <article className="step-card" id="radar">
                <span className="step-number">03</span>
                <span className="step-icon" aria-hidden="true">
                  <ShieldCheck size={21} />
                </span>
                <h3>{t('pages.home.step3Title')}</h3>
                <p>{t('pages.home.step3Body')}</p>
              </article>
            </div>
          </div>
        </section>

        <section className="cta-section">
          <div className="container cta-panel">
            <div>
              <span className="eyebrow plain">{t('pages.home.ctaEyebrow')}</span>
              <h2>
                {t('pages.home.ctaTitleLine1')}
                <br />
                {t('pages.home.ctaTitleLine2')}
              </h2>
            </div>
            <Link to="/farmer/price" className="button button-light touch-target">
              {t('pages.home.ctaButton')} <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <span className="cta-leaf" aria-hidden="true">
              <Leaf size={74} />
            </span>
          </div>
        </section>
      </main>
    </AppShell>
  )
}
