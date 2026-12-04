import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useLocation } from 'react-router-dom'
import type { UserRole } from '../api/types'
import { getHomeRouteForRole } from './navigation'
import { useAuth } from './useAuth'

interface ProtectedRouteProps {
  children: ReactNode
  allowedRoles?: UserRole[]
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { t } = useTranslation()
  const location = useLocation()
  const { user, isAuthenticated, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="container">
        <div className="state-card dashboard-loading" role="status">
          {t('common.loading')}
        </div>
      </div>
    )
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (allowedRoles && !allowedRoles.includes(user.role as UserRole)) {
    return (
      <main className="container market-main">
        <section className="content-card" role="alert">
          <h1>{t('common.unauthorizedTitle')}</h1>
          <p>{t('common.unauthorizedBody')}</p>
          <div className="hero-actions">
            <Link className="button button-primary button-small" to={getHomeRouteForRole(user.role)}>
              {t('common.backToPortal')}
            </Link>
            <Link className="button button-outline button-small" to="/public">
              {t('nav.publicSummary')}
            </Link>
          </div>
        </section>
      </main>
    )
  }

  return <>{children}</>
}
