import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { AlertTriangle, ChevronDown, Globe, LogOut, Menu, User as UserIcon, Wifi, X } from 'lucide-react'
import { getHomeRouteForRole, getNavItemsForRole } from '../auth/navigation'
import { useAuth } from '../auth/useAuth'
import { useLowBandwidth } from '../app/useLowBandwidth'
import { useToast } from '../app/useToast'
import { TourContext } from '../demo/TourContext'
import { useQuery } from '@tanstack/react-query'
import { apiClient } from '../api/useApi'
import { useLocation } from 'react-router-dom'
import { Bell } from 'lucide-react'

function TradeAlerts({owner}:{owner:string}) {
  const {i18n}=useTranslation()
  const notices=useQuery({
    queryKey:['trade-notices',owner], queryFn:({signal})=>apiClient.getNotifications(signal),
    refetchInterval:15000,
  })
  const count=notices.data?.filter(n=>n.transaction_id && !n.read_at).length
  return count ? <Link to="/dashboard#inbox" aria-label={(i18n.language.startsWith('bn')?'নোটিফিকেশন ':'Notifications ')+count}>
    <Bell size={17}/> {count}</Link> : null
}

export function Brand() {
  return (
    <Link className="brand" to="/" aria-label="মাটির হাট · Matir Hut">
      <img src={`${import.meta.env.BASE_URL}matir-hut-logo.png`} alt="" width={62} height={62} />
    </Link>
  )
}

export function LanguageToggle() {
  const { i18n, t } = useTranslation()
  const current = i18n.language === 'en' ? 'en' : 'bn'

  return (
    <div className="lang-toggle" role="group" aria-label={t('common.languageLabel')}>
      <Globe size={14} aria-hidden="true" />
      <button
        type="button"
        className={`lang-btn${current === 'bn' ? ' active' : ''}`}
        aria-pressed={current === 'bn'}
        onClick={() => void i18n.changeLanguage('bn')}
      >
        {t('common.bangla')}
      </button>
      <button
        type="button"
        className={`lang-btn${current === 'en' ? ' active' : ''}`}
        aria-pressed={current === 'en'}
        onClick={() => void i18n.changeLanguage('en')}
      >
        {t('common.english')}
      </button>
    </div>
  )
}

export function LowBandwidthToggle() {
  const { t } = useTranslation()
  const { isLowBandwidth, toggleLowBandwidth } = useLowBandwidth()

  return (
    <button
      type="button"
      className={`low-bw-toggle${isLowBandwidth ? ' active' : ''}`}
      aria-pressed={isLowBandwidth}
      aria-label={t('lowBandwidth.toggleAria')}
      onClick={toggleLowBandwidth}
    >
      <Wifi size={14} aria-hidden="true" />
      <span>{t('lowBandwidth.toggleLabel')}</span>
      <span className="low-bw-state">
        {isLowBandwidth ? t('lowBandwidth.on') : t('lowBandwidth.off')}
      </span>
    </button>
  )
}

export function AppShell({
  children,
  showSimulatedNotice = true,
}: {
  children: ReactNode
  showSimulatedNotice?: boolean
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user, isShowcase, showcaseRole, isDevMockSession, logout } = useAuth()
  const location=useLocation()
  // Only the menu shows a demo profile. Protected routes still require a real user.
  const profile = user ?? (showcaseRole ? { name: t(showcaseRole==='buyer'?'auth.demoBuyer':'auth.demoFarmer'), role: showcaseRole } : null)
  const { isLowBandwidth, setLowBandwidth } = useLowBandwidth()
  const toast = useToast()
  const [menuOpen, setMenuOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)

  const userTriggerRef = useRef<HTMLButtonElement | null>(null)
  const mobileMenuBtnRef = useRef<HTMLButtonElement | null>(null)
  const userMenuWrapperRef = useRef<HTMLDivElement | null>(null)

  const navItems = getNavItemsForRole(user?.role)
  if(isShowcase) navItems.splice(0,1,{to:'/dashboard',labelKey:'nav.portal'})

  useEffect(() => {
    if (!userMenuOpen) return
    const handleOutsideClick = (event: MouseEvent) => {
      if (userMenuWrapperRef.current && !userMenuWrapperRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [userMenuOpen])

  async function handleSignOut() {
    setUserMenuOpen(false)
    setMenuOpen(false)
    await logout()
    toast.info(t('toasts.signedOut'), { dedupeKey: 'signed-out' })
    navigate('/login')
  }

  function handleUserMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && userMenuOpen) {
      event.preventDefault()
      setUserMenuOpen(false)
      userTriggerRef.current?.focus()
    }
  }

  function handleMobileDrawerKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && menuOpen) {
      event.preventDefault()
      setMenuOpen(false)
      mobileMenuBtnRef.current?.focus()
    }
  }

  return (
    <div className={`app-shell${isLowBandwidth ? ' low-bandwidth' : ''}`}>
      <a className="skip-link" href="#main-content">
        {t('common.skipToContent')}
      </a>

      <header className="site-header">
        <div className="container header-inner">
          <Brand />

          <nav className="main-nav desktop-nav" aria-label="Primary navigation">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`}
              >
                {t(item.labelKey)}
              </NavLink>
            ))}
          </nav>

          <div className="header-controls">
            <LowBandwidthToggle />
            <LanguageToggle />
            {user && !isDevMockSession && (user.role==='buyer'||user.role==='farmer') &&
              !['/dashboard','/buyer/appeals'].includes(location.pathname) && <TradeAlerts owner={user.id}/>}

            {profile ? (
              <div
                className="user-menu-wrapper"
                ref={userMenuWrapperRef}
                onKeyDown={handleUserMenuKeyDown}
              >
                <button
                  ref={userTriggerRef}
                  type="button"
                  className="user-menu-trigger"
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  aria-label={`${profile.name} (${t(`roles.${profile.role}`, { defaultValue: profile.role })})`}
                  onClick={() => setUserMenuOpen((prev) => !prev)}
                >
                  <span className="user-avatar" aria-hidden="true">
                    {profile.name.slice(0, 1)}
                  </span>
                  <span className="user-menu-meta">
                    <strong>{profile.name}</strong>
                    <small>{t(`roles.${profile.role}`, { defaultValue: profile.role })}</small>
                  </span>
                  <ChevronDown size={14} aria-hidden="true" />
                </button>

                {userMenuOpen && (
                  <div className="user-menu-dropdown" role="menu">
                    <Link
                      to={getHomeRouteForRole(profile.role)}
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                    >
                      <UserIcon size={14} aria-hidden="true" /> {t('nav.portal')}
                    </Link>
                    <button type="button" role="menuitem" onClick={() => void handleSignOut()}>
                      <LogOut size={14} aria-hidden="true" /> {t('nav.logout')}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="auth-header-actions">
                <Link className="nav-login" to="/login">
                  {t('nav.login')}
                </Link>
                <Link className="button button-primary button-small" to="/register">
                  {t('nav.register')}
                </Link>
              </div>
            )}

            <button
              ref={mobileMenuBtnRef}
              type="button"
              className="mobile-menu"
              aria-expanded={menuOpen}
              aria-label={t('common.toggleMenu')}
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              {menuOpen ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav
            className="mobile-drawer"
            aria-label="Mobile navigation"
            onKeyDown={handleMobileDrawerKeyDown}
          >
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `mobile-nav-link${isActive ? ' nav-link-active' : ''}`}
                onClick={() => setMenuOpen(false)}
              >
                {t(item.labelKey)}
              </NavLink>
            ))}
            <div className="mobile-drawer-footer">
              <div className="mobile-drawer-toggles">
                <LowBandwidthToggle />
                <LanguageToggle />
              </div>
              {profile ? (
                <button
                  type="button"
                  className="button button-outline button-small"
                  onClick={() => void handleSignOut()}
                >
                  <LogOut size={14} aria-hidden="true" /> {t('nav.logout')}
                </button>
              ) : (
                <div className="mobile-auth-links">
                  <Link
                    className="button button-outline button-small"
                    to="/login"
                    onClick={() => setMenuOpen(false)}
                  >
                    {t('nav.login')}
                  </Link>
                  <Link
                    className="button button-primary button-small"
                    to="/register"
                    onClick={() => setMenuOpen(false)}
                  >
                    {t('nav.register')}
                  </Link>
                </div>
              )}
            </div>
          </nav>
        )}
      </header>

      {showSimulatedNotice && (
        <div className="simulated-strip" role="note">
          <div className="container simulated-strip-inner">
            <span className="simulated-pill">
              <AlertTriangle size={13} aria-hidden="true" /> {t('common.simulatedBadge')}
            </span>
            <span>{t('common.simulatedNotice')}</span>
            {isDevMockSession && <strong className="dev-mock-pill">{t('common.devMockNotice')}</strong>}
          </div>
        </div>
      )}
      <TourContext />

      {isLowBandwidth && (
        <div className="low-bw-banner" role="status" aria-live="polite">
          <div className="container low-bw-banner-inner">
            <span className="low-bw-pill">
              <Wifi size={14} aria-hidden="true" /> {t('lowBandwidth.activeBadge')}
            </span>
            <span className="low-bw-banner-text">{t('lowBandwidth.activeNotice')}</span>
            <button
              type="button"
              className="button button-outline button-small touch-target"
              onClick={() => setLowBandwidth(false)}
            >
              {t('lowBandwidth.turnOff')}
            </button>
          </div>
        </div>
      )}

      <div id="main-content" className="shell-content" tabIndex={-1}>
        {children}
      </div>

      <footer className="site-footer">
        <div className="container footer-inner">
          <Brand />
          <span>{t('footer.tagline')}</span>
          <span className="footer-note">{t('footer.demoNote')}</span>
          <span>{t('footer.copyright')}</span>
        </div>
      </footer>
    </div>
  )
}
