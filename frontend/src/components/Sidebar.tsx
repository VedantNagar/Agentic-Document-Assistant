import { LayoutGrid, LogOut, Plus } from 'lucide-react'
import { Link, NavLink } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { useWorkspaces } from '../workspaces/useWorkspaces'
import { Avatar } from './Avatar'
import { Brand } from './Brand'
import { Monogram } from './Monogram'
import { ThemeToggle } from './ThemeToggle'
import { focusRing } from './styles'

const item = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${focusRing} ${
    isActive ? 'bg-primary-soft font-medium text-primary-text' : 'text-muted hover:bg-surface-2 hover:text-fg'
  }`

// The app's main navigation: every case one click away from anywhere.
// onNavigate lets the phone version close itself after a choice.
export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth()
  const { workspaces } = useWorkspaces()

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center px-4">
        <Link to="/" onClick={onNavigate} aria-label="Legal Research Assistant, home" className={`rounded-lg ${focusRing}`}>
          <Brand size="sm" />
        </Link>
      </div>

      <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col px-3">
        <NavLink to="/" end onClick={onNavigate} className={item}>
          <LayoutGrid className="mx-1 h-4 w-4" aria-hidden />
          All workspaces
        </NavLink>

        <div className="mt-5 flex items-center justify-between pl-2.5">
          <h2 className="text-xs font-medium text-subtle">Your workspaces</h2>
          <Link
            to="/?new=1"
            onClick={onNavigate}
            aria-label="Add a workspace"
            title="New workspace"
            className={`flex h-7 w-7 items-center justify-center rounded-md text-subtle hover:bg-surface-2 hover:text-fg ${focusRing}`}
          >
            <Plus className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        {/* Only this list scrolls, so the account row below never moves.
            The padding leaves room for the focus ring, which would be cut off. */}
        <ul aria-label="Your workspaces" className="-mx-1 mt-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1">
          {workspaces?.map((ws) => (
            <li key={ws.id}>
              <NavLink to={`/workspaces/${ws.id}`} onClick={onNavigate} title={ws.name} className={item}>
                <Monogram name={ws.name} size="sm" />
                <span className="truncate">{ws.name}</span>
              </NavLink>
            </li>
          ))}
          {workspaces?.length === 0 && <li className="px-2.5 py-2 text-sm text-subtle">None yet</li>}
        </ul>
      </nav>

      <div className="shrink-0 space-y-2 border-t border-line p-3">
        <div className="flex items-center justify-between pl-2.5 text-sm text-muted">
          Theme
          <ThemeToggle />
        </div>
        <div className="flex items-center gap-1">
          <NavLink to="/account" onClick={onNavigate} aria-label={`Your account, ${user?.name}`} className={(s) => `${item(s)} min-w-0 flex-1`}>
            <Avatar user={user} />
            <span className="min-w-0">
              <span className="block truncate font-medium text-fg">{user?.name}</span>
              <span className="block truncate text-xs font-normal text-subtle">{user?.email}</span>
            </span>
          </NavLink>
          <button
            onClick={logout}
            aria-label="Log out"
            title="Log out"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-subtle hover:bg-surface-2 hover:text-fg ${focusRing}`}
          >
            <LogOut className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  )
}
