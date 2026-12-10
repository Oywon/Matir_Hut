import './i18n'
import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, PackageCheck, ShieldCheck, Wheat } from 'lucide-react'
import './App.css'
import { AUTH_EXPIRED_EVENT } from './api/client'
import { ErrorBoundary } from './app/ErrorBoundary'
import { LowBandwidthProvider } from './app/LowBandwidthProvider'
import { ToastProvider } from './app/ToastProvider'
import { useLowBandwidth } from './app/useLowBandwidth'
import { useToast } from './app/useToast'
import { AuthProvider } from './auth/AuthContext'
import { ProtectedRoute } from './auth/ProtectedRoute'
import { getHomeRouteForRole } from './auth/navigation'
import { useAuth } from './auth/useAuth'
import { clearDemoSession, DEMO_USERS, resetDemoData, startDemo } from './demo/demoApi'
import { AppShell } from './layout/AppShell'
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

function RolePortalRedirect() {
  const { user } = useAuth()
  return <Navigate to={getHomeRouteForRole(user?.role)} replace />
}

function DemoLauncher() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const roles = [
    { key: 'farmer', title: 'কৃষক', description: 'বিক্রির তথ্য দিন, ক্রেতার নিশ্চিতকরণ ও মজুত দেখুন।', person: DEMO_USERS.farmer },
    { key: 'buyer', title: 'ক্রেতা / ব্যবসায়ী', description: 'বিক্রি নিশ্চিত বা আপত্তি জানান, মজুত ঘোষণা ও ছাড় পরিচালনা করুন।', person: DEMO_USERS.buyer },
    { key: 'moderator', title: 'মডারেটর', description: 'সিমুলেটেড Radar সংকেত ও পর্যালোচনা কিউ দেখুন।', person: DEMO_USERS.moderator },
    { key: 'authority', title: 'কৃষি কর্মকর্তা', description: 'নামবিহীন বাজার সূচক ও সমষ্টিগত প্রতিবেদন দেখুন।', person: DEMO_USERS.authority },
    { key: 'admin', title: 'অ্যাডমিন', description: 'ডেমো কনফিগারেশন, থ্রেশহোল্ড ও audit chain explorer ব্যবহার করুন।', person: DEMO_USERS.admin },
  ] as const

  function enter(role: (typeof roles)[number]['key']) {
    startDemo(role)
    queryClient.clear()
    navigate('/app')
  }

  function resetSamples() {
    resetDemoData()
    clearDemoSession()
    queryClient.clear()
  }

  return (
    <AppShell>
      <main id="main-content" className="container demo-launcher">
        <span className="eyebrow plain">বাংলাদেশ কৃষি বাজার · ইন্টারেক্টিভ ডেমো</span>
        <h1>আপনি কোন অভিজ্ঞতাটি দেখতে চান?</h1>
        <p className="demo-intro">
          যেকোনো role বেছে নিয়ে sample workflow চালান। এখানে দেখানো নাম, লেনদেন, দাম ও বাজারের সব তথ্য কাল্পনিক; এগুলো কোনো বাস্তব কৃষক বা বাজারের তথ্য নয়।
        </p>
        <div className="demo-role-grid">
          {roles.map((item) => (
            <article className="demo-role-card" key={item.key}>
              <span className="demo-role-icon" aria-hidden="true">
                {item.key === 'farmer' ? (
                  <Wheat size={20} />
                ) : item.key === 'buyer' ? (
                  <PackageCheck size={20} />
                ) : (
                  <ShieldCheck size={20} />
                )}
              </span>
              <h2>{item.title}</h2>
              <p>{item.description}</p>
              <small>
                {item.person.name} · {item.person.phone}
              </small>
              <button type="button" className="button button-primary touch-target" onClick={() => enter(item.key)}>
                এই role-এ ডেমো খুলুন <ArrowRight size={16} aria-hidden="true" />
              </button>
            </article>
          ))}
        </div>
        <div className="demo-actions">
          <Link className="button button-outline touch-target" to="/market">
            বাংলাদেশের demo বাজারদর দেখুন
          </Link>
          <button type="button" className="button button-quiet touch-target" onClick={resetSamples}>
            ডেমো sample data reset
          </button>
        </div>
      </main>
    </AppShell>
  )
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/market" element={<FarmerPricePage />} />
      <Route path="/demo" element={<DemoLauncher />} />
      <Route path="/login" element={<LoginPage />} />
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

