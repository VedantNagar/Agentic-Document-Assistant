import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AccountPage } from './pages/AccountPage'
import { AppLayout } from './components/AppLayout'
import { ErrorBoundary } from './components/ErrorBoundary'
import { AuthProvider } from './auth/AuthContext'
import { RequireAuth } from './auth/RequireAuth'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'
import { WorkspacePage } from './pages/WorkspacePage'
import { WorkspacesPage } from './pages/WorkspacesPage'

// The map of URLs to pages. Private pages share one route that checks the
// login and draws the sidebar around them.
function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        {/* By default the router applies URL changes slightly later than other
            state. Pages here keep state in the URL (open chat, create form) next
            to normal state, and for a moment the two disagreed: a first question
            blinked out just after it was sent. false = update both together. */}
        <BrowserRouter useTransitions={false}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route path="/" element={<WorkspacesPage />} />
              <Route path="/workspaces/:workspaceId" element={<WorkspacePage />} />
              <Route path="/account" element={<AccountPage />} />
            </Route>
            {/* Unknown URLs go home (which redirects to login if needed). */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  )
}

export default App
