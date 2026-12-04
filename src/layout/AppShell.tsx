import { useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { AlertTriangle, ChevronDown, Globe, LogOut, Menu, Sprout, User as UserIcon, X } from 'lucide-react'
import { getHomeRouteForRole, getNavItemsForRole } from '../auth/navigation'
import { useAuth } from '../auth/useAuth'

export function Brand({ inverse = false }: { inverse?: boolean }) {
  const { t } = useTranslation()
  return (
    <Link className={`brand${inverse ? ' brand-inverse' : ''}`} to="/" aria-label={t('brand.homeAria')}>
      <span className="brand-mark">
        <Sprout size={21} strokeWidth={2.2} />
      </span>
      <span>
        {t('brand.name')}
        <span className="brand-latin">{t('brand.latin')}</span>
      </span>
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

export function AppShell({
  children,
  showSimulatedNotice = true,
}: {
  children: ReactNode
  showSimulatedNotice?: boolean
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user, isAuthenticated, isDevMockSession, logout } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)

  const navItems = getNavItemsForRole(user?.role)

  async function handleSignOut() {
    setUserMenuOpen(false)
    setMenuOpen(false)
    await logout()
    navigate('/login')
  }

  return (
    <div className="app-shell">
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
            <LanguageToggle />

            {isAuthenticated && user ? (
              <div className="user-menu-wrapper">
                <button
                  type="button"
                  className="user-menu-trigger"
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setUserMenuOpen((prev) => !prev)}
                >
                  <span className="user-avatar" aria-hidden="true">
                    {user.name.slice(0, 1)}
                  </span>
                  <span className="user-menu-meta">
                    <strong>{user.name}</strong>
                    <small>{t(`roles.${user.role}`, { defaultValue: user.role })}</small>
                  </span>
                  <ChevronDown size={14} aria-hidden="true" />
                </button>

                {userMenuOpen && (
                  <div className="user-menu-dropdown" role="menu">
                    <Link
                      to={getHomeRouteForRole(user.role)}
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                    >
                      <UserIcon size={14} /> {t('nav.portal')}
                    </Link>
                    <button type="button" role="menuitem" onClick={() => void handleSignOut()}>
                      <LogOut size={14} /> {t('nav.logout')}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="auth-header-actions">
                <Link className="nav-login" to="/login">
                  {t('nav.login')}
                </Link>
                <Link className="button button-primary button-small" to="/onboarding">
                  {t('nav.register')}
                </Link>
              </div>
            )}

            <button
              type="button"
              className="mobile-menu"
              aria-expanded={menuOpen}
              aria-label={t('common.toggleMenu')}
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              {menuOpen ? <X size={21} /> : <Menu size={21} />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav className="mobile-drawer" aria-label="Mobile navigation">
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
              <LanguageToggle />
              {isAuthenticated && user ? (
                <button
                  type="button"
                  className="button button-outline button-small"
                  onClick={() => void handleSignOut()}
                >
                  <LogOut size={14} /> {t('nav.logout')}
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
                    to="/onboarding"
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

      <div className="shell-content">{children}</div>

      <footer className="site-footer">
        <div className="container footer-inner">
          <Brand inverse />
          <span>{t('footer.tagline')}</span>
          <span className="footer-note">{t('footer.demoNote')}</span>
          <span>{t('footer.copyright')}</span>
        </div>
      </footer>
    </div>
  )
}
