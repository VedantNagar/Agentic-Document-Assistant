import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { Brand } from '../components/Brand'
import { useAuth } from './useAuth'

// Wraps private pages. Not logged in → go to /login, remembering where the
// user was heading (with ?tab= / ?chat=) so login can send them back there.
// This only hides pages; real protection is the backend checking the token.
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div role="status" aria-label="Loading" className="flex min-h-dvh animate-pulse items-center justify-center">
        <Brand size="lg" />
      </div>
    )
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }
  return children
}
