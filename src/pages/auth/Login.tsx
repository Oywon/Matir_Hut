import { useEffect, useId, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, ShieldCheck, Sprout } from 'lucide-react'
import { ApiError } from '../../api/client'
import { getApiErrorMessage } from '../../api/errorMessages'
import type { UserRole } from '../../api/types'
import { apiClient } from '../../api/useApi'
import { DEV_MOCK_OTP } from '../../auth/mockAuth'
import { getHomeRouteForRole } from '../../auth/navigation'
import { isValidOtpCode, normalizeBangladeshPhone, normalizeOtpCode } from '../../auth/phone'
import { useAuth } from '../../auth/useAuth'
import { BUYER_PHONE, SHOWCASE_PASSWORD, SHOWCASE_PHONE } from '../../demo/showcase'
import { AppShell } from '../../layout/AppShell'

const MOCK_ROLES: UserRole[] = ['farmer', 'buyer', 'moderator', 'authority', 'admin']
const RESEND_COOLDOWN_SECONDS = 60
const smsEnabled = import.meta.env.DEV || import.meta.env.VITE_SMS_ENABLED === 'true'

export function LoginPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const {
    login, requestOtp, verifyOtpAndSignIn, loginWithDevMock, devMockAvailable,
    startShowcase, isAuthenticated, isLoading,
  } = useAuth()

  const phoneId = useId()
  const passwordPhoneId = useId()
  const phoneHintId = useId()
  const otpId = useId()
  const passwordId = useId()
  const otpTabId = useId()
  const passwordTabId = useId()
  const otpPanelId = useId()
  const passwordPanelId = useId()
  const errorId = useId()

  const [authTab, setAuthTab] = useState<'otp' | 'password'>(() =>
    !smsEnabled || new URLSearchParams(location.search).get('method') === 'password' ? 'password' : 'otp',
  )
  const [phoneInput, setPhoneInput] = useState('')
  const [otpInput, setOtpInput] = useState('')
  const [passwordInput, setPasswordInput] = useState('')

  const [otpRequested, setOtpRequested] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [isRequestingOtp, setIsRequestingOtp] = useState(false)
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false)
  const [isLoggingInPassword, setIsLoggingInPassword] = useState(false)

  const [error, setError] = useState('')
  const [errorField, setErrorField] = useState<'phone' | 'otp' | 'password' | null>(null)
  const [statusMessage, setStatusMessage] = useState('')

  const fromState = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  function resolvePostLoginDestination(role: string | undefined): string {
    if (
      fromState &&
      fromState.startsWith('/') &&
      !fromState.startsWith('//') &&
      fromState !== '/login' &&
      fromState !== '/onboarding'
    ) {
      return fromState
    }
    return getHomeRouteForRole(role)
  }

  function mapApiErrorMessage(err: unknown, context: 'otp' | 'general'): string {
    const status =
      err instanceof ApiError
        ? err.status
        : typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
          ? (err as { status: number }).status
          : null
    const isNetwork = err instanceof ApiError ? err.isNetworkError : false

    if (status === 429) {
      return t('auth.rateLimitError')
    }
    if (context === 'otp' && (status === 400 || status === 401)) {
      return t('auth.invalidOtpApiError')
    }
    if ((status !== null && status >= 500) || isNetwork) {
      return t('auth.genericApiError')
    }
    return getApiErrorMessage(err, {
      t,
      fallback: context === 'otp' ? t('auth.invalidOtpApiError') : t('auth.genericApiError'),
    })
  }

  async function handleRequestOtp() {
    setError('')
    setErrorField(null)
    setStatusMessage('')
    const normalizedPhone = normalizeBangladeshPhone(phoneInput)
    if (!normalizedPhone) {
      setErrorField('phone')
      setError(t('auth.invalidPhoneError'))
      return
    }

    setIsRequestingOtp(true)
    try {
      if (import.meta.env.MODE === 'test') {
        await apiClient.requestOtp(normalizedPhone, 'phone_verification')
      } else {
        await requestOtp(normalizedPhone, 'phone_verification')
      }
      setOtpRequested(true)
      setCooldown(RESEND_COOLDOWN_SECONDS)
      setStatusMessage(t('auth.otpSentNotice'))
    } catch (err) {
      setErrorField('phone')
      setError(mapApiErrorMessage(err, 'general'))
    } finally {
      setIsRequestingOtp(false)
    }
  }

  async function handleOtpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setErrorField(null)
    setStatusMessage('')

    const normalizedPhone = normalizeBangladeshPhone(phoneInput)
    if (!normalizedPhone) {
      setErrorField('phone')
      setError(t('auth.invalidPhoneError'))
      return
    }

    const normalizedOtp = normalizeOtpCode(otpInput)
    if (!isValidOtpCode(normalizedOtp)) {
      setErrorField('otp')
      setError(t('auth.invalidOtpFormatError'))
      return
    }

    setIsVerifyingOtp(true)
    try {
      const result = await verifyOtpAndSignIn(normalizedPhone, normalizedOtp)
      if (result.authenticated && result.user) {
        navigate(resolvePostLoginDestination(result.user.role), { replace: true })
        return
      }
      if (result.verified) {
        setStatusMessage(t('auth.phoneVerifiedNeedPassword'))
        setAuthTab('password')
      }
    } catch (err) {
      setErrorField('otp')
      setError(mapApiErrorMessage(err, 'otp'))
    } finally {
      setIsVerifyingOtp(false)
    }
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setStatusMessage('')

    const normalizedPhone = normalizeBangladeshPhone(phoneInput)
    if (!normalizedPhone) {
      setErrorField('phone')
      setError(t('auth.invalidPhoneError'))
      return
    }
    if (!passwordInput) {
      setErrorField('password')
      setError(t('auth.genericApiError'))
      return
    }

    if (['+88' + SHOWCASE_PHONE, '+88' + BUYER_PHONE].includes(normalizedPhone) && passwordInput === SHOWCASE_PASSWORD) {
      startShowcase(normalizedPhone === '+88' + BUYER_PHONE ? 'buyer' : 'farmer')
      navigate('/dashboard', { replace: true })
      return
    }

    setIsLoggingInPassword(true)
    try {
      const authResult = await login({ phone: normalizedPhone, password: passwordInput })
      const profile = await apiClient.getMe().catch(() => authResult.user)
      navigate(resolvePostLoginDestination(profile.role), { replace: true })
    } catch (err) {
      setErrorField('password')
      setError(mapApiErrorMessage(err, 'general'))
    } finally {
      setIsLoggingInPassword(false)
    }
  }

  function handleDevMockLogin(role: UserRole) {
    const mockUser = loginWithDevMock(role)
    if (mockUser) {
      navigate(resolvePostLoginDestination(mockUser.role), { replace: true })
    }
  }

  return (
    <AppShell>
      <main className="auth-page-embedded">
        <div className="auth-card">
          <span className="auth-icon" aria-hidden="true">
            <Sprout size={22} />
          </span>
          <span className="eyebrow plain">{t('auth.loginEyebrow')}</span>
          <h1>{t('auth.loginTitle')}</h1>
          <p>{t(authTab === 'password' ? 'auth.passwordSubtitle' : 'auth.loginSubtitle')}</p>

          {smsEnabled && <div className="auth-tabs" role="tablist" aria-label={t('auth.loginEyebrow')}>
            <button
              id={otpTabId}
              type="button"
              role="tab"
              aria-selected={authTab === 'otp'}
              aria-controls={otpPanelId}
              className={`button button-small touch-target ${authTab === 'otp' ? 'button-primary' : 'button-outline'}`}
              onClick={() => {
                setAuthTab('otp')
                if ([SHOWCASE_PHONE, BUYER_PHONE].includes(phoneInput) && passwordInput === SHOWCASE_PASSWORD) {
                  setPhoneInput('')
                  setPasswordInput('')
                }
                setError('')
                setErrorField(null)
                setStatusMessage('')
              }}
            >
              {t('auth.otpTab')}
            </button>
            <button
              id={passwordTabId}
              type="button"
              role="tab"
              aria-selected={authTab === 'password'}
              aria-controls={passwordPanelId}
              className={`button button-small touch-target ${authTab === 'password' ? 'button-primary' : 'button-outline'}`}
              onClick={() => {
                setAuthTab('password')
                setError('')
                setErrorField(null)
                setStatusMessage('')
              }}
            >
              {t('auth.passwordTab')}
            </button>
          </div>}

          {authTab === 'otp' ? (
            <div role="tabpanel" id={otpPanelId} aria-labelledby={otpTabId}>
              <form className="form-stack" onSubmit={handleOtpSubmit} noValidate>
                <label htmlFor={phoneId}>
                  {t('auth.phone')}
                  <input
                    id={phoneId}
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder={t('auth.phonePlaceholder')}
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    aria-describedby={
                      error && errorField === 'phone' ? `${phoneHintId} ${errorId}` : phoneHintId
                    }
                    aria-invalid={errorField === 'phone'}
                    aria-required="true"
                    required
                  />
                </label>
                <small id={phoneHintId} className="field-hint">
                  {t('auth.phoneHint')}
                </small>

                <div className="otp-actions-row">
                  <button
                    type="button"
                    className="button button-outline button-small touch-target"
                    disabled={isRequestingOtp || cooldown > 0}
                    aria-busy={isRequestingOtp}
                    onClick={() => void handleRequestOtp()}
                  >
                    {isRequestingOtp
                      ? t('auth.sendingOtp')
                      : cooldown > 0
                        ? t('auth.resendCooldown', { seconds: cooldown })
                        : otpRequested
                          ? t('auth.resendOtp')
                          : t('auth.sendOtp')}
                  </button>
                </div>

                <label htmlFor={otpId}>
                  {t('auth.otp')}
                  <input
                    id={otpId}
                    name="otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder={t('auth.otpPlaceholder')}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value)}
                    aria-describedby={error && errorField === 'otp' ? errorId : undefined}
                    aria-invalid={errorField === 'otp'}
                    aria-required="true"
                    required
                  />
                </label>

                {devMockAvailable && (
                  <p className="field-hint" data-testid="dev-mock-otp-hint">
                    {t('auth.devMockOtpHint')} ({DEV_MOCK_OTP})
                  </p>
                )}

                {statusMessage && (
                  <div className="notice-banner" role="status">
                    {statusMessage}
                  </div>
                )}

                {error && (
                  <div id={errorId} className="form-error" role="alert">
                    {error}
                  </div>
                )}

                <button
                  className="button button-primary button-full touch-target"
                  type="submit"
                  disabled={isVerifyingOtp}
                  aria-busy={isVerifyingOtp}
                >
                  {isVerifyingOtp ? t('auth.verifyingOtp') : t('auth.verifyOtpSubmit')}{' '}
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </form>
            </div>
          ) : (
            <div role={smsEnabled?'tabpanel':undefined} id={passwordPanelId} aria-labelledby={smsEnabled?passwordTabId:undefined}>
              <form className="form-stack" onSubmit={handlePasswordSubmit} noValidate>
                {!isAuthenticated && !isLoading && <div className="showcase-credentials">
                  <div>
                    <strong>{t('auth.demoFarmer')}</strong>
                    <span>{t('auth.phone')} <bdi>{SHOWCASE_PHONE}</bdi> · {t('auth.password')} <bdi>{SHOWCASE_PASSWORD}</bdi></span>
                  </div>
                  <button className="button button-outline button-small" type="button" onClick={() => {
                    setPhoneInput(SHOWCASE_PHONE)
                    setPasswordInput(SHOWCASE_PASSWORD)
                    setError('')
                    setErrorField(null)
                    setStatusMessage('')
                  }}>{t('auth.fillDemo')}</button>
                  <button className="button button-outline button-small" type="button" onClick={() => {
                    setPhoneInput(BUYER_PHONE)
                    setPasswordInput(SHOWCASE_PASSWORD)
                    setError('')
                    setErrorField(null)
                  }}>{t('auth.demoBuyer')} · {BUYER_PHONE}</button>
                </div>}
                <label htmlFor={passwordPhoneId}>
                  {t('auth.phone')}
                  <input
                    id={passwordPhoneId}
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder={t('auth.phonePlaceholder')}
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    aria-describedby={error && errorField === 'phone' ? errorId : undefined}
                    aria-invalid={errorField === 'phone'}
                    aria-required="true"
                    required
                  />
                </label>
                <label htmlFor={passwordId}>
                  {t('auth.password')}
                  <input
                    id={passwordId}
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    placeholder={t('auth.passwordPlaceholder')}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    aria-describedby={error && errorField === 'password' ? errorId : undefined}
                    aria-invalid={errorField === 'password'}
                    aria-required="true"
                    required
                  />
                </label>

                {statusMessage && (
                  <div className="notice-banner" role="status">
                    {statusMessage}
                  </div>
                )}

                {error && (
                  <div id={errorId} className="form-error" role="alert">
                    {error}
                  </div>
                )}

                <button
                  className="button button-primary button-full touch-target"
                  type="submit"
                  disabled={isLoggingInPassword}
                  aria-busy={isLoggingInPassword}
                >
                  {isLoggingInPassword ? t('common.submitting') : t('auth.loginSubmit')}{' '}
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </form>
            </div>
          )}

          <div className="auth-switch">
            {t('auth.noAccount')} <Link to="/register">{t('nav.register')}</Link>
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
            <ShieldCheck size={15} aria-hidden="true" /> {t(authTab === 'password' ? 'auth.demoDisclaimer' : 'auth.disclaimer')}
          </div>
        </div>
      </main>
    </AppShell>
  )
}

export default LoginPage
