import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { Workspace } from '../api/types'
import { AppLayout } from '../components/AppLayout'

const inputClass =
  'block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none'
const primaryButton =
  'rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50'
const secondaryButton = 'rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100'

// A workspace is one matter or case: its own documents and chats.
export function WorkspacesPage() {
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null) // null = still loading
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    api<Workspace[]>('/workspaces')
      .then(setWorkspaces)
      .catch((err) => setLoadError(err.message))
  }, [])

  // After create/rename/delete we update the list we already have instead of
  // fetching it again: the server's response tells us exactly what changed.
  const added = (ws: Workspace) => setWorkspaces((list) => [ws, ...(list ?? [])])
  const updated = (ws: Workspace) => setWorkspaces((list) => list?.map((w) => (w.id === ws.id ? ws : w)) ?? null)
  const removed = (id: number) => setWorkspaces((list) => list?.filter((w) => w.id !== id) ?? null)

  return (
    <AppLayout>
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold text-slate-900">Workspaces</h1>
        <p className="text-sm text-slate-500">One workspace per case or matter.</p>
      </div>

      <CreateWorkspaceForm onCreated={added} />

      {loadError && <p role="alert" className="mt-6 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}
      {workspaces === null && !loadError && <p className="mt-6 text-slate-500">Loading…</p>}
      {workspaces?.length === 0 && (
        <p className="mt-6 rounded-xl border border-dashed border-slate-300 p-8 text-center text-slate-500">
          No workspaces yet. Create one above to start uploading documents.
        </p>
      )}

      <ul className="mt-6 grid gap-4 sm:grid-cols-2">
        {workspaces?.map((ws) => (
          <WorkspaceCard key={ws.id} workspace={ws} onUpdated={updated} onDeleted={removed} />
        ))}
      </ul>
    </AppLayout>
  )
}

function CreateWorkspaceForm({ onCreated }: { onCreated: (ws: Workspace) => void }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const ws = await api<Workspace>('/workspaces', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), description: description.trim() || null }),
      })
      onCreated(ws)
      setName('')
      setDescription('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create workspace.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          aria-label="Workspace name"
          placeholder="Name, e.g. Sharma v. State"
          required
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
        <input
          aria-label="Description"
          placeholder="Description (optional)"
          maxLength={500}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={inputClass}
        />
        <button type="submit" disabled={saving || !name.trim()} className={`${primaryButton} shrink-0`}>
          {saving ? 'Creating…' : 'New workspace'}
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </form>
  )
}

type Mode = 'view' | 'edit' | 'confirmDelete'

function WorkspaceCard({
  workspace,
  onUpdated,
  onDeleted,
}: {
  workspace: Workspace
  onUpdated: (ws: Workspace) => void
  onDeleted: (id: number) => void
}) {
  const [mode, setMode] = useState<Mode>('view')
  const [name, setName] = useState(workspace.name)
  const [description, setDescription] = useState(workspace.description ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (action: () => Promise<void>) => {
    setError(null)
    setBusy(true)
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  const save = (e: FormEvent) => {
    e.preventDefault()
    run(async () => {
      const ws = await api<Workspace>(`/workspaces/${workspace.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim(), description: description.trim() || null }),
      })
      onUpdated(ws)
      setMode('view')
    })
  }

  const remove = () =>
    run(async () => {
      await api<void>(`/workspaces/${workspace.id}`, { method: 'DELETE' })
      onDeleted(workspace.id)
    })

  const cancelEdit = () => {
    setName(workspace.name)
    setDescription(workspace.description ?? '')
    setError(null)
    setMode('view')
  }

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      {mode === 'edit' ? (
        <form onSubmit={save} className="space-y-2">
          <input aria-label="Workspace name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
          <input
            aria-label="Description"
            placeholder="Description (optional)"
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
          />
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !name.trim()} className={primaryButton}>
              Save
            </button>
            <button type="button" onClick={cancelEdit} className={secondaryButton}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <Link to={`/workspaces/${workspace.id}`} className="text-lg font-medium text-slate-900 hover:underline">
            {workspace.name}
          </Link>
          {workspace.description && <p className="mt-1 text-sm text-slate-600">{workspace.description}</p>}
          <p className="mt-2 text-xs text-slate-400">Created {new Date(workspace.created_at).toLocaleDateString()}</p>

          {mode === 'confirmDelete' ? (
            // Asked in place rather than with a browser popup: the warning
            // spells out that documents and chats go too, which can't be undone.
            <div className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-800">
              <p>Delete this workspace with all its documents and chats? This cannot be undone.</p>
              <div className="mt-2 flex gap-2">
                <button
                  onClick={remove}
                  disabled={busy}
                  className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {busy ? 'Deleting…' : 'Delete'}
                </button>
                <button onClick={() => setMode('view')} className={secondaryButton}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-3 flex gap-2">
              <button onClick={() => setMode('edit')} className={secondaryButton}>
                Rename
              </button>
              <button onClick={() => setMode('confirmDelete')} className={`${secondaryButton} text-red-700`}>
                Delete
              </button>
            </div>
          )}
        </>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </li>
  )
}
