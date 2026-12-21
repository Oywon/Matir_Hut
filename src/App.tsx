import './i18n'
import { lazy, Suspense, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import './App.css'
import { AUTH_EXPIRED_EVENT } from './api/client'
import { ErrorBoundary } from './app/ErrorBoundary'
import { LowBandwidthProvider } from './app/LowBandwidthProvider'
import { ToastProvider } from './app/ToastProvider'
import { useLowBandwidth } from './app/useLowBandwidth'
import { useToast } from './app/useToast'
import { AuthProvider } from './auth/AuthContext'
import { Dashboard } from './dashboard/Dashboard'
import { ProtectedRoute } from './auth/ProtectedRoute'
import { getHomeRouteForRole } from './auth/navigation'
import { useAuth } from './auth/useAuth'
import { GuidedDemo } from './demo/GuidedDemo'
import { GuidedDemo as PracticeDemo } from './GuidedDemo'
import { AppShell } from './layout/AppShell'
import { DemoJoinPage, DemoMarketPage } from './demo/PresentationTools'
import { LotPassport } from './pages/marketIntelligence/LotPassport'
import './pages/marketIntelligence/marketIntelligence.css'
import { RegisterPage } from './pages/AuthPages'
import { LoginPage } from './pages/auth/Login'
import { OnboardingPage } from './pages/auth/Onboarding'
import { Appeals as BuyerAppealsPage } from './pages/buyer/Appeals'
import { Lots as BuyerLotsPage } from './pages/buyer/Lots'
import { Pending as BuyerPendingPage } from './pages/buyer/Pending'
import { Release } from './pages/buyer/Release'
import { StockDeclaration } from './pages/buyer/StockDeclaration'
import { FarmerPricePage } from './pages/FarmerPages'
import { FairPrice } from './pages/farmer/FairPrice'
import { LotDetail } from './pages/farmer/LotDetail'
import { Lots } from './pages/farmer/Lots'
import { BulkUpload } from './pages/farmer/BulkUpload'
import { SaleEntry } from './pages/farmer/SaleEntry'
import { HomePage } from './pages/HomePage'
import { DocsPage, PublicPage } from './pages/PublicPages'
import { AdminPage, AuthorityPage, ModeratorPage } from './pages/StaffPages'

const ImpactSimulator = lazy(() => import('./pages/marketIntelligence/ImpactSimulator').then(
  ({ ImpactSimulator: Page }) => ({ default: Page }),
))

function RolePortalRedirect() {
  const { user } = useAuth()
  return <Navigate to={getHomeRouteForRole(user?.role)} replace />
}

function DemoEntry() {
  const { search } = useLocation()
  if (new URLSearchParams(search).has('step')) return <Navigate to={`/demo/live${search}`} replace />
  return <AppShell showSimulatedNotice={false}><PracticeDemo /></AppShell>
}

function MarketEntry() {
  const { search } = useLocation()
  return new URLSearchParams(search).get('demo') === '1' ? <DemoMarketPage /> : <FarmerPricePage />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/market" element={<MarketEntry />} />
      <Route path="/join" element={<DemoJoinPage />} />
      <Route path="/demo" element={<DemoEntry />} />
      <Route path="/demo/live" element={<GuidedDemo />} />
      <Route path="/simulation" element={<Suspense><ImpactSimulator /></Suspense>} />
      <Route path="/lots/:id/passport" element={<LotPassport mode="private" />} />
      <Route path="/transactions/:id/passport" element={<LotPassport mode="transaction" />} />
      <Route path="/passport/:id" element={<LotPassport mode="public" />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/dashboard" element={<Dashboard />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route path="/public" element={<PublicPage />} />
      <Route path="/docs" element={<DocsPage />} />
      <Route path="/farmer/price" element={<FairPrice />} />

      <Route
        path="/farmer/sale"
        element={
          <ProtectedRoute allowedRoles={['farmer']}>
            <SaleEntry />
          </ProtectedRoute>
        }
      />
      <Route
        path="/farmer/bulk"
        element={
          <ProtectedRoute allowedRoles={['farmer']}>
            <BulkUpload />
          </ProtectedRoute>
        }
      />
      <Route
        path="/farmer/lots"
        element={
          <ProtectedRoute allowedRoles={['farmer']}>
            <Lots />
          </ProtectedRoute>
        }
      />
      <Route
        path="/farmer/lots/:id"
        element={
          <ProtectedRoute allowedRoles={['farmer']}>
            <LotDetail />
          </ProtectedRoute>
        }
      />
      <Route
        path="/buyer/pending"
        element={
          <ProtectedRoute allowedRoles={['buyer']}>
            <BuyerPendingPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/buyer/lots"
        element={
          <ProtectedRoute allowedRoles={['buyer']}>
            <BuyerLotsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/buyer/lots/:id/declare-stock"
        element={
          <ProtectedRoute allowedRoles={['buyer']}>
            <StockDeclaration />
          </ProtectedRoute>
        }
      />
      <Route
        path="/buyer/lots/:id/release"
        element={
          <ProtectedRoute allowedRoles={['buyer']}>
            <Release />
          </ProtectedRoute>
        }
      />
      <Route
        path="/buyer/appeals"
        element={
          <ProtectedRoute allowedRoles={['buyer']}>
            <BuyerAppealsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/moderator"
        element={
          <ProtectedRoute allowedRoles={['moderator', 'admin']}>
            <ModeratorPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/authority"
        element={
          <ProtectedRoute allowedRoles={['authority', 'admin']}>
            <AuthorityPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app"
        element={
          <ProtectedRoute>
            <RolePortalRedirect />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

function AuthSessionToastBridge() {
  const { t } = useTranslation()
  const toast = useToast()

  useEffect(() => {
    const handleAuthExpired = () => {
      toast.warning(t('toasts.sessionExpired'), { dedupeKey: 'auth-expired' })
    }
    globalThis.addEventListener?.(AUTH_EXPIRED_EVENT, handleAuthExpired)
    return () => {
      globalThis.removeEventListener?.(AUTH_EXPIRED_EVENT, handleAuthExpired)
    }
  }, [t, toast])

  return null
}

function LowBandwidthQuerySync() {
  const queryClient = useQueryClient()
  const { isLowBandwidth } = useLowBandwidth()

  useEffect(() => {
    const prevQueries = queryClient.getDefaultOptions().queries ?? {}
    queryClient.setDefaultOptions({
      queries: {
        ...prevQueries,
        refetchOnWindowFocus: !isLowBandwidth,
        refetchOnReconnect: !isLowBandwidth,
      },
    })
  }, [queryClient, isLowBandwidth])

  return null
}

export function App() {
  return (
    <ErrorBoundary>
      <LowBandwidthProvider>
        <ToastProvider>
          <AuthProvider>
            <AuthSessionToastBridge />
            <LowBandwidthQuerySync />
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </LowBandwidthProvider>
    </ErrorBoundary>
  )
}

export default App

