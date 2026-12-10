import './i18n'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import './App.css'
import { AuthProvider } from './auth/AuthContext'
import { ProtectedRoute } from './auth/ProtectedRoute'
import { getHomeRouteForRole } from './auth/navigation'
import { useAuth } from './auth/useAuth'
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

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/market" element={<FarmerPricePage />} />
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

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
