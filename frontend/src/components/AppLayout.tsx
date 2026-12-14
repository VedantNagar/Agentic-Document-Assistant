import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/useAuth'

// The frame around every logged-in page: top bar with the app name (a link
// home), the user's name and Log out. Pages only supply their own content.
export function AppLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth()

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
        <Link to="/" className="font-semibold text-slate-900">
          Legal Research Assistant
        </Link>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-slate-600">{user?.name}</span>
          <button onClick={logout} className="text-slate-900 underline">
            Log out
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl p-6">{children}</main>
    </div>
  )
}
