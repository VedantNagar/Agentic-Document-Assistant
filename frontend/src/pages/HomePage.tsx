import { useAuth } from '../auth/useAuth'

// Placeholder for the logged-in area. Step 3 turns this into the workspaces list.
export function HomePage() {
  const { user, logout } = useAuth()

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
        <span className="font-semibold text-slate-900">Legal Research Assistant</span>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-slate-600">{user?.name}</span>
          <button onClick={logout} className="text-slate-900 underline">
            Log out
          </button>
        </div>
      </header>
      <section className="p-6 text-slate-700">
        <p>Logged in as {user?.email}. Workspaces come in the next step.</p>
      </section>
    </main>
  )
}
