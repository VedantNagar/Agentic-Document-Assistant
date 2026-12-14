import { useEffect, useState } from 'react'
import { api } from './api/client'

type Status = 'checking' | 'ok' | 'down'

// Step 1 only proves the chain works: browser → Vite proxy → FastAPI.
// Real pages (login, workspaces, chat) replace this in the next steps.
function App() {
  const [status, setStatus] = useState<Status>('checking')

  useEffect(() => {
    api<{ status: string }>('/health')
      .then(() => setStatus('ok'))
      .catch(() => setStatus('down'))
  }, [])

  const label = {
    checking: 'Checking backend…',
    ok: 'Backend connected',
    down: 'Backend not reachable. Is docker compose up?',
  }[status]

  const color = {
    checking: 'bg-gray-400',
    ok: 'bg-green-500',
    down: 'bg-red-500',
  }[status]

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm text-center">
        <h1 className="text-2xl font-semibold text-slate-900">Legal Research Assistant</h1>
        <p className="mt-4 flex items-center justify-center gap-2 text-slate-600">
          <span className={`inline-block h-3 w-3 rounded-full ${color}`} />
          {label}
        </p>
      </div>
    </main>
  )
}

export default App
