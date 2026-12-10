import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowRight, Check, Sprout } from 'lucide-react'
import { apiClient } from '../../api/useApi'
import { useAuth } from '../../auth/useAuth'
import type { SupportedLanguage } from '../../i18n'
import { AppShell } from '../../layout/AppShell'
import { ONBOARDING_PREFS_STORAGE_KEY, ONBOARDING_UPAZILAS } from './onboardingConfig'

export function OnboardingPage() {
  const { i18n, t } = useTranslation()
  const { user, isAuthenticated, isDevMockSession } = useAuth()

  const nameId = useId()
  const upazilaId = useId()
  const languageId = useId()
  const consentId = useId()
  const errorId = useId()

  const [fullNameInput, setFullNameInput] = useState<string | null>(null)
  const [upazila, setUpazila] = useState('')
  const [preferredLanguage, setPreferredLanguage] = useState<SupportedLanguage>(
    i18n.language === 'en' ? 'en' : 'bn',
  )
  const [consentChecked, setConsentChecked] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [errorField, setErrorField] = useState<'fullName' | 'upazila' | 'consent' | null>(null)
  const [savedSuccess, setSavedSuccess] = useState(false)

  const fullName = fullNameInput ?? user?.name ?? ''

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setErrorField(null)
    setSavedSuccess(false)

    const trimmedName = fullName.trim()
    if (trimmedName.length < 2) {
      setErrorField('fullName')
      setError(t('pages.onboarding.nameRequiredError'))
      return
    }
    if (!ONBOARDING_UPAZILAS.includes(upazila as (typeof ONBOARDING_UPAZILAS)[number])) {
      setErrorField('upazila')
      setError(t('pages.onboarding.upazilaRequiredError'))
      return
    }
    if (!consentChecked) {
      setErrorField('consent')
      setError(t('pages.onboarding.consentRequiredError'))
      return
    }

    setIsSubmitting(true)
    try {
      // Verify active session if signed in against backend; do not invent an onboarding endpoint.
      if (isAuthenticated && !isDevMockSession) {
        await apiClient.getMe()
      }

      await i18n.changeLanguage(preferredLanguage)
      try {
        globalThis.localStorage?.setItem(
          ONBOARDING_PREFS_STORAGE_KEY,
          JSON.stringify({
            fullName: trimmedName,
            upazila,
            preferredLanguage,
            consented: true,
          }),
        )
      } catch {
        // Ignore storage errors in restricted environments
      }

      setSavedSuccess(true)
    } catch {
      setError(t('pages.onboarding.apiError'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AppShell>
      <main className="auth-page-embedded">
        <div className="auth-card">
          <span className="auth-icon" aria-hidden="true">
            <Sprout size={22} />
          </span>
          <span className="eyebrow plain">{t('pages.onboarding.eyebrow')}</span>
          <h1>{t('pages.onboarding.title')}</h1>
          <p>{t('pages.onboarding.subtitle')}</p>

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            <label htmlFor={nameId} data-required="true">
              {t('pages.onboarding.fullNameLabel')}
              <input
                id={nameId}
                name="fullName"
                type="text"
                minLength={2}
                maxLength={120}
                placeholder={t('pages.onboarding.fullNamePlaceholder')}
                value={fullName}
                onChange={(e) => {
                  setFullNameInput(e.target.value)
                  if (errorField === 'fullName') {
                    setError('')
                    setErrorField(null)
                  }
                }}
                aria-invalid={errorField === 'fullName'}
                aria-describedby={error && errorField === 'fullName' ? errorId : undefined}
                aria-required="true"
                required
              />
            </label>

            <label htmlFor={upazilaId} data-required="true">
              {t('pages.onboarding.upazilaLabel')}
              <select
                id={upazilaId}
                name="upazila"
                value={upazila}
                onChange={(e) => {
                  setUpazila(e.target.value)
                  if (errorField === 'upazila') {
                    setError('')
                    setErrorField(null)
                  }
                }}
                aria-invalid={errorField === 'upazila'}
                aria-describedby={error && errorField === 'upazila' ? errorId : undefined}
                aria-required="true"
                required
              >
                <option value="" disabled>
                  {t('pages.onboarding.upazilaPlaceholder')}
                </option>
                {ONBOARDING_UPAZILAS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>

            <label htmlFor={languageId}>
              {t('pages.onboarding.preferredLanguageLabel')}
              <select
                id={languageId}
                name="preferredLanguage"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value === 'en' ? 'en' : 'bn')}
              >
                <option value="bn">{t('common.bangla')}</option>
                <option value="en">{t('common.english')}</option>
              </select>
            </label>

            <label className="checkbox-row" htmlFor={consentId}>
              <input
                id={consentId}
                name="consent"
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => {
                  setConsentChecked(e.target.checked)
                  if (errorField === 'consent') {
                    setError('')
                    setErrorField(null)
                  }
                }}
                aria-invalid={errorField === 'consent'}
                aria-describedby={error && errorField === 'consent' ? errorId : undefined}
                aria-required="true"
                required
              />
              <span>{t('pages.onboarding.consentLabel')}</span>
            </label>

            {error && (
              <div id={errorId} className="form-error" role="alert">
                {error}
              </div>
            )}

            {savedSuccess && (
              <div className="notice-banner" role="status">
                <Check size={16} aria-hidden="true" /> {t('pages.onboarding.savedLocallyNotice')}
              </div>
            )}

            <button
              className="button button-primary button-full touch-target"
              type="submit"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
            >
              {isSubmitting ? t('pages.onboarding.submitting') : t('pages.onboarding.submit')}{' '}
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </form>

          <div className="auth-switch">
            {t('auth.hasAccount')} <Link to="/login">{t('auth.loginSubmit')}</Link>
          </div>
        </div>
      </main>
    </AppShell>
  )
}

export default OnboardingPage
