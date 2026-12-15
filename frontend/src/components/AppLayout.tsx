import { useEffect, useRef, useState } from 'react'
import { Menu as MenuIcon, X } from 'lucide-react'
import { Link, Outlet } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { WorkspacesProvider } from '../workspaces/WorkspacesProvider'
import { Avatar } from './Avatar'
import { Brand } from './Brand'
import { Sidebar } from './Sidebar'
import { focusRing } from './styles'

// The frame around every logged-in page: a permanent sidebar on wide screens,
// a slim top bar with a slide-in menu on smaller ones. It is a layout route
// (see App.tsx): only <Outlet /> changes between pages, so the sidebar keeps
// its place and scroll position instead of being rebuilt on every click.
export function AppLayout() {
  const { user } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <WorkspacesProvider>
      <div className="min-h-dvh lg:flex">
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-line bg-surface lg:block">
          <Sidebar />
        </aside>

        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface px-3 lg:hidden">
          <button
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            className={`flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg ${focusRing}`}
          >
            <MenuIcon className="h-5 w-5" aria-hidden />
          </button>
          <Link to="/" aria-label="Legal Research Assistant, home" className={`rounded-lg ${focusRing}`}>
            <Brand size="sm" />
          </Link>
          <Link to="/account" aria-label={`Your account, ${user?.name}`} className={`ml-auto rounded-full ${focusRing}`}>
            <Avatar user={user} />
          </Link>
        </header>
        {menuOpen && <MenuDrawer onClose={() => setMenuOpen(false)} />}

        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
    </WorkspacesProvider>
  )
}

// A native <dialog>: the browser keeps keyboard focus inside it, closes it on
// Escape and makes the page behind it inactive, all without extra code.
function MenuDrawer({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      aria-label="Menu"
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()} // a click on the dimmed area
      className="m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r border-line bg-surface text-fg backdrop:bg-black/50"
    >
      <button
        onClick={onClose}
        aria-label="Close menu"
        className={`absolute right-2 top-3.5 flex h-9 w-9 items-center justify-center rounded-lg text-subtle hover:bg-surface-2 hover:text-fg ${focusRing}`}
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
      <Sidebar onNavigate={onClose} />
    </dialog>
  )
}
