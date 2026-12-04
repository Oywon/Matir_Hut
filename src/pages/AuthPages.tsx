import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, ShieldCheck, Sprout } from 'lucide-react'
import type { UserRole } from '../api/types'
import { apiClient } from '../api/useApi'
import { getHomeRouteForRole } from '../auth/navigation'
import { useAuth } from '../auth/useAuth'
import { AppShell } from '../layout/AppShell'
import { PlaceholderCard } from './PlaceholderCard'

const MOCK_ROLES: UserRole[] = ['farmer', 'buyer', 'moderator', 'authority', 'admin']

function AuthFormView({ mode, headingAs = 'h1' }: { mode: 'login' | 'register'; headingAs?: 'h1' | 'h2' }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const { login, register, loginWithDevMock, devMockAvailable } = useAuth()
  const [error, setError] = useState('')
  const [verifyPhone, setVerifyPhone] = useState('')
  const [recovery, setRecovery] = useState(false)
  const [otpMessage, setOtpMessage] = useState('')
  const isRegister = mode === 'register'

  const fromState = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname

  async function otpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    try {
      if (recovery) {
        await apiClient.confirmPasswordReset({
          phone: values.phone ?? '',
          code: values.code ?? '',
          new_password: values.new_password ?? '',
        })
      } else {
        await apiClient.verifyOtp({
          phone: values.phone ?? '',
          code: values.code ?? '',
        })
      }
      setVerifyPhone('')
      setRecovery(false)
      setOtpMessage('Completed. Please sign in.')
      navigate('/login')
    } catch (err) {
      setOtpMessage(err instanceof Error ? err.message : String(err))
    }
  }

  async function requestCode(phone: string) {
    try {
      await apiClient.requestOtp(phone, recovery ? 'password_reset' : 'phone_verification')
      setOtpMessage('If eligible, a code will be sent.')
    } catch (err) {
      setOtpMessage(err instanceof Error ? err.message : String(err))
    }
  }

  const mutation = useMutation({
    mutationFn: async (values: Record<string, string>) => {
      if (mode === 'login') {
        return login({ phone: values.phone ?? '', password: values.password ?? '' })
      }
      return register({
        name: values.name ?? '',
        phone: values.phone ?? '',
        password: values.password ?? '',
        role: (values.role === 'buyer' ? 'buyer' : 'farmer'),
      })
    },
    onSuccess: (result) => {
      if ('verification_required' in result && result.verification_required) {
        setVerifyPhone(result.phone || '')
        return
      }
      if (!('user' in result)) {
        setError('No access token returned')
        return
      }
      setError('')
      navigate(fromState || getHomeRouteForRole(result.user.role), { replace: true })
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : String(reason)),
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    mutation.mutate(Object.fromEntries(formData.entries()) as Record<string, string>)
  }

  function handleDevMockLogin(role: UserRole) {
    const mockUser = loginWithDevMock(role)
    if (mockUser) {
      navigate(getHomeRouteForRole(mockUser.role), { replace: true })
    }
  }

  return (
    <div className="auth-card">
      <span className="auth-icon">
        <Sprout size={22} />
      </span>
      <span className="eyebrow plain">{isRegister ? t('auth.registerEyebrow') : t('auth.loginEyebrow')}</span>
      {headingAs === 'h1' ? (
        <h1>{isRegister ? t('auth.registerTitle') : t('auth.loginTitle')}</h1>
      ) : (
        <h2>{isRegister ? t('auth.registerTitle') : t('auth.loginTitle')}</h2>
      )}
      <p>{isRegister ? t('auth.registerSubtitle') : t('auth.loginSubtitle')}</p>

      {verifyPhone || recovery ? (
        <form className="form-stack" onSubmit={otpSubmit}>
          <label>
            {t('auth.phone')}
            <input
              name="phone"
              value={verifyPhone}
              onChange={(e) => setVerifyPhone(e.target.value)}
              required
            />
          </label>
          <button
            type="button"
            className="button button-outline"
            disabled={!verifyPhone}
            onClick={() => void requestCode(verifyPhone)}
          >
            {t('auth.requestCode')}
          </button>
          <label>
            {t('auth.otp')}
            <input name="code" pattern="[0-9]{6}" required autoComplete="one-time-code" />
          </label>
          {recovery && (
            <label>
              {t('auth.newPassword')}
              <input name="new_password" type="password" minLength={10} required />
            </label>
          )}
          <button className="button button-primary">{t('auth.confirm')}</button>
          <button
            type="button"
            className="button button-outline"
            onClick={() => {
              setVerifyPhone('')
              setRecovery(false)
            }}
          >
            {t('auth.back')}
          </button>
        </form>
      ) : (
        <form className="form-stack" onSubmit={submit}>
          {isRegister && (
            <label>
              {t('auth.name')}
              <input name="name" required minLength={2} maxLength={120} placeholder={t('auth.namePlaceholder')} />
            </label>
          )}
          <label>
            {t('auth.phone')}
            <input
              name="phone"
              required
              minLength={7}
              maxLength={32}
              placeholder={t('auth.phonePlaceholder')}
              autoComplete="tel"
            />
          </label>
          <label>
            {t('auth.password')}
            <input
              name="password"
              type="password"
              required
              minLength={isRegister ? 10 : 1}
              maxLength={128}
              placeholder={isRegister ? t('auth.newPasswordPlaceholder') : t('auth.passwordPlaceholder')}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
            />
          </label>
          {isRegister && (
            <label>
              {t('auth.role')}
              <select name="role" required defaultValue="farmer">
                <option value="farmer">{t('roles.farmer')}</option>
                <option value="buyer">{t('roles.buyer')}</option>
              </select>
            </label>
          )}
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <button className="button button-primary button-full" disabled={mutation.isPending}>
            {mutation.isPending
              ? t('common.submitting')
              : isRegister
                ? t('auth.registerSubmit')
                : t('auth.loginSubmit')}{' '}
            <ArrowRight size={16} />
          </button>
        </form>
      )}

      {otpMessage && <p role="status">{otpMessage}</p>}

      {!isRegister && !recovery && !verifyPhone && (
        <div className="auth-switch">
          <button className="button button-outline button-small" onClick={() => setRecovery(true)}>
            {t('auth.forgotPassword')}
          </button>
          <button className="button button-outline button-small" onClick={() => setVerifyPhone('+880')}>
            {t('auth.verifyPhone')}
          </button>
        </div>
      )}

      <div className="auth-switch">
        {isRegister ? t('auth.hasAccount') : t('auth.noAccount')}{' '}
        <Link to={isRegister ? '/login' : '/onboarding'}>
          {isRegister ? t('auth.loginSubmit') : t('auth.registerSubmit')}
        </Link>
      </div>

      {devMockAvailable && (
        <div className="dev-mock-box">
          <strong>{t('auth.devMockTitle')}</strong>
          <small>{t('auth.devMockHint')}</small>
          <div className="dev-mock-roles">
            <span>{t('auth.signInAsMock')}</span>
            {MOCK_ROLES.map((role) => (
              <button
                key={role}
                type="button"
                className="button button-outline button-small"
                onClick={() => handleDevMockLogin(role)}
              >
                {t(`roles.${role}`)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="auth-disclaimer">
        <ShieldCheck size={15} /> {t('auth.disclaimer')}
      </div>
    </div>
  )
}

export function LoginPage() {
  return (
    <AppShell>
      <main className="auth-page-embedded">
        <AuthFormView mode="login" />
      </main>
    </AppShell>
  )
}

export function OnboardingPage() {
  const { t } = useTranslation()
  return (
    <AppShell>
      <main className="container market-main">
        <div className="welcome-row">
          <div>
            <span className="eyebrow plain">{t('pages.onboarding.eyebrow')}</span>
            <h1>{t('pages.onboarding.title')}</h1>
            <p>{t('pages.onboarding.subtitle')}</p>
          </div>
        </div>
        <div className="workspace-grid">
          <AuthFormView mode="register" headingAs="h2" />
          <PlaceholderCard
            title={t('pages.onboarding.comingSoonNote')}
            description={t('pages.onboarding.subtitle')}
          />
        </div>
      </main>
    </AppShell>
  )
}
