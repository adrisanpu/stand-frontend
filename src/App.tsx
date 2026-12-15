import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthContext'
import { ProtectedRoute } from './auth/ProtectedRoute'
import AdminShell from './core/admin/AdminShell'
import GameHomeEntry from './core/admin/GameHomeEntry'
import Login from './pages/Login'
import Logout from './auth/Logout'
import BillingSuccess from './pages/BillingSuccess'
import BillingCancel from './pages/BillingCancel'
import BillingCheckout from './pages/BillingCheckout'
import GamePreviewPage from './pages/GamePreviewPage'
import InputDebugOverlay from './core/input/InputDebugOverlay'
import ParticipantShell from './core/participant/ParticipantShell'
import ValidatorShell from './core/validator/ValidatorShell'
import Duel3MobilePage from './games/duel3/Duel3MobilePage'
import Duel3RankingPage from './games/duel3/Duel3RankingPage'

function RootRedirect() {
  const { isAuthenticated, isInitializing } = useAuth()
  if (isInitializing) {
    return <div role="status">Cargando...</div>
  }
  // Always redirect to login if not authenticated
  // This ensures we don't try to access protected routes without auth
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }
  return <Navigate to="/admin/games" replace />
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/logout" element={<Logout />} />
      <Route path="/billing/checkout" element={<BillingCheckout />} />
      <Route path="/preview/:gameType" element={<GamePreviewPage />} />
      <Route path="/duel3" element={<Duel3MobilePage />} />
      <Route path="/duel3/ranking" element={<Duel3RankingPage />} />
      <Route
        path="/billing/success"
        element={
          <ProtectedRoute>
            <BillingSuccess />
          </ProtectedRoute>
        }
      />
      <Route
        path="/billing/cancel"
        element={
          <ProtectedRoute>
            <BillingCancel />
          </ProtectedRoute>
        }
      />
      <Route path="/play/:gameId" element={<ParticipantShell />} />
      <Route path="/display/:gameId" element={<Navigate to="/home" replace />} />
      <Route path="/redeem" element={<ValidatorShell />} />
      <Route path="/redeem/:gameId" element={<ValidatorShell />} />
      <Route
        path="/admin/*"
        element={<ProtectedRoute><AdminShell /></ProtectedRoute>}
      />
      <Route
        path="/home/*"
        element={
          <ProtectedRoute>
            <GameHomeEntry />
          </ProtectedRoute>
        }
      />
      <Route path="/" element={<RootRedirect />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
        <InputDebugOverlay />
      </AuthProvider>
    </BrowserRouter>
  )
}
