import { createContext, useContext } from 'react'
import type { User } from '../api/types'

// Kept apart from AuthProvider: Vite's fast refresh (instant updates on save)
// only works for files that export nothing but components.

export interface AuthState {
  user: User | null
  // True only while we check a saved token on page load. Without it, a
  // logged-in user would flash the login page before /auth/me answers.
  loading: boolean
  // True when the saved login could not be checked because the server didn't
  // answer. That is not "logged out", so it gets its own screen.
  unreachable: boolean
  retry: () => void
  login: (email: string, password: string) => Promise<void>
  register: (name: string, email: string, password: string, inviteCode?: string) => Promise<void>
  logout: () => void
  // After the account page saves a change, so the header updates at once.
  updateUser: (user: User) => void
}

// "Context" lets any component read the logged-in user without passing it
// down through every level of props.
export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
