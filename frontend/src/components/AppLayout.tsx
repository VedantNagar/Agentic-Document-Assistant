import type { ReactNode } from 'react'
import { LogOut } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { Avatar } from './Avatar'
import { Brand } from './Brand'
import { ThemeToggle } from './ThemeToggle'
import { focusRing } from './styles'

// One width on every page: if the header changed width between pages, the
// logo and buttons would jump sideways on each navigation.
const WIDTH = 'max-w-7xl'

// The frame around every logged-in page: top bar with the brand (a link
// home), theme switch, the user and Log out. Pages only supply their content.

export function AppLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth()

  return (
    <div className="min-h-screen">
      {/* Sticky so Log out and the way home stay reachable on long pages. */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/85 backdrop-blur">
        <div className={`mx-auto flex h-14 items-center justify-between gap-4 px-4 sm:px-6 ${WIDTH}`}>
          <Link to="/" aria-label="Legal Research Assistant, all workspaces" className={`rounded-lg ${focusRing}`}>
            <Brand compact />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            {/* The avatar and name open the account page, as on most sites. */}
            <Link
              to="/account"
              aria-label="Your account"
              title="Your account"
              className={`flex items-center gap-2 rounded-full py-0.5 pr-0.5 hover:bg-surface-2 sm:pr-3 ${focusRing}`}
            >
              <Avatar user={user} />
              <span className="hidden max-w-40 truncate text-sm text-muted sm:inline">{user?.name}</span>
            </Link>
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
      <main className={`mx-auto px-4 py-8 sm:px-6 ${WIDTH}`}>{children}</main>
    </div>
  )
}
