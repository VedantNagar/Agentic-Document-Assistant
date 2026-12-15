import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { Brand } from '../components/Brand'
import { Button } from '../components/ui'
import { useAuth } from './useAuth'

// Wraps private pages. Not logged in → go to /login, remembering where the
// user was heading (with ?tab= / ?chat=) so login can send them back there.
// This only hides pages; real protection is the backend checking the token.
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading, unreachable, retry } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div role="status" aria-label="Loading" className="flex min-h-dvh animate-pulse items-center justify-center">
        <Brand size="lg" />
      </div>
    )
  }
  if (!user && unreachable) {
    // Asking for the password here would be wrong: the login is still fine.
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <div role="alert" className="max-w-sm text-center">
          <h1 className="font-serif text-2xl font-semibold text-fg">Can't reach the server</h1>
          <p className="mt-2 text-sm text-muted">
            You are still logged in. Check your internet connection, or wait a minute if the server is restarting.
          </p>
          <Button className="mt-6" onClick={retry}>
            Try again
          </Button>
        </div>
      </div>
    )
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }
  return children
}
