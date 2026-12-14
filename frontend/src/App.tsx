import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AccountPage } from './pages/AccountPage'
import { ErrorBoundary } from './components/ErrorBoundary'
import { AuthProvider } from './auth/AuthContext'
import { RequireAuth } from './auth/RequireAuth'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'
import { WorkspacePage } from './pages/WorkspacePage'
import { WorkspacesPage } from './pages/WorkspacesPage'

const privatePage = (page: ReactNode) => <RequireAuth>{page}</RequireAuth>

// The map of URLs to pages. Private pages are wrapped in <RequireAuth>.
function App() {
  return (
    <ErrorBoundary>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/" element={privatePage(<WorkspacesPage />)} />
          <Route path="/workspaces/:workspaceId" element={privatePage(<WorkspacePage />)} />
          <Route path="/account" element={privatePage(<AccountPage />)} />
          {/* Unknown URLs go home (which redirects to login if needed). */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
    </ErrorBoundary>
  )
}

export default App
