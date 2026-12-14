import type { ReactNode } from 'react'
import { LogOut } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { initials } from '../lib/format'
import { Brand } from './Brand'
import { ThemeToggle } from './ThemeToggle'
import { focusRing } from './styles'

// The frame around every logged-in page: top bar with the brand (a link
// home), theme switch, the user and Log out. Pages only supply their content.
export function AppLayout({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { user, logout } = useAuth()

  return (
    <div className="min-h-screen">
      {/* Sticky so Log out and the way home stay reachable on long pages. */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/85 backdrop-blur">
        <div className={`mx-auto flex h-14 items-center justify-between gap-4 px-4 sm:px-6 ${wide ? 'max-w-7xl' : 'max-w-6xl'}`}>
          <Link to="/" aria-label="Legal Research Assistant, all workspaces" className={`rounded-lg ${focusRing}`}>
            <Brand compact />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <div className="hidden items-center gap-2 sm:flex">
              <span
                aria-hidden
                className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-text"
              >
                {user ? initials(user.name) : ''}
              </span>
              <span className="max-w-40 truncate text-sm text-muted">{user?.name}</span>
            </div>
            <button
              onClick={logout}
              aria-label="Log out"
              title="Log out"
              className={`flex h-8 items-center gap-1.5 rounded-lg px-2 text-sm text-muted hover:bg-surface-2 hover:text-fg ${focusRing}`}
            >
              <LogOut className="h-4 w-4" aria-hidden />
              <span className="hidden md:inline">Log out</span>
            </button>
          </div>
        </div>
      </header>
      <main className={`mx-auto px-4 py-8 sm:px-6 ${wide ? 'max-w-7xl' : 'max-w-6xl'}`}>{children}</main>
    </div>
  )
}
