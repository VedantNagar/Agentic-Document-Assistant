import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { api, tokenStore, UNAUTHORIZED_EVENT } from '../api/client'
import type { TokenResponse, User } from '../api/types'
import { AuthContext } from './useAuth'

// Holds the logged-in user for the whole app; read it with useAuth().
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(() => tokenStore.get() !== null)

  // On page load, a saved token may be expired, so ask the backend who it belongs to.
  useEffect(() => {
    if (!tokenStore.get()) return
    api<User>('/auth/me')
      .then(setUser)
      // A rejected token was already cleared by the API client. Any other failure
      // (offline, server restarting) says nothing about the token, so keep it.
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  // Any API call that gets a 401 later (token expired mid-session) logs us out.
  useEffect(() => {
    const onUnauthorized = () => setUser(null)
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const { access_token } = await api<TokenResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
    tokenStore.set(access_token)
    setUser(await api<User>('/auth/me'))
  }, [])

  const register = useCallback(
    async (name: string, email: string, password: string, inviteCode?: string) => {
      await api<User>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password, invite_code: inviteCode }),
      })
      // Log straight in: making someone type the password twice is pointless.
      await login(email, password)
    },
    [login],
  )

  const logout = useCallback(() => {
    tokenStore.clear()
    setUser(null)
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, updateUser: setUser }}>
      {children}
    </AuthContext.Provider>
  )
}
