import { useState, type FormEvent } from 'react'
import { Briefcase, CalendarDays, FileText, MessageSquare, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api/client'
import type { Workspace } from '../api/types'
import { Menu } from '../components/Menu'
import { Monogram } from '../components/Monogram'
import { focusRing } from '../components/styles'
import { Button, Card, ErrorMessage, Input } from '../components/ui'
import { formatDate, plural } from '../lib/format'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useWorkspaces } from '../workspaces/useWorkspaces'

// A workspace is one matter or case: its own documents and chats.
export function WorkspacesPage() {
  const { workspaces, error: loadError, added, updated, removed } = useWorkspaces()
  const [query, setQuery] = useState('')
  useDocumentTitle('Workspaces')

  // Whether the create form is open lives in the URL (/?new=1), so the "+" in
  // the sidebar can open it from any page.
  const [searchParams, setSearchParams] = useSearchParams()
  const creating = searchParams.has('new')
  const setCreating = (open: boolean) => setSearchParams(open ? { new: '1' } : {})

  const empty = workspaces?.length === 0

  // A search box only once the list is long enough to need one.
  const SEARCH_FROM = 7
  const q = query.trim().toLowerCase()
  const shown = q ? (workspaces ?? []).filter((w) => `${w.name} ${w.description ?? ''}`.toLowerCase().includes(q)) : workspaces

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-fg">Workspaces</h1>
          <p className="mt-1 text-sm text-muted">One workspace per case or matter, with its own documents and chats.</p>
        </div>
        {!creating && !empty && (
          <Button onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" aria-hidden />
            New workspace
          </Button>
        )}
      </div>

      {creating && <CreateWorkspaceForm onCreated={(ws) => {
            added(ws)
            setCreating(false)
          }} onCancel={() => setCreating(false)} />}

      {loadError && <ErrorMessage className="mt-6">{loadError}</ErrorMessage>}

      {workspaces === null && !loadError && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Loading workspaces">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-xl border border-line bg-surface" />
          ))}
        </div>
      )}

      {empty && !creating && (
        <div className="mt-10 flex flex-col items-center rounded-2xl border border-dashed border-line bg-surface px-6 py-16 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-soft text-primary-text">
            <Briefcase className="h-6 w-6" aria-hidden />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-fg">No workspaces yet</h2>
          <p className="mt-1 max-w-sm text-sm text-muted">
            Create a workspace for a case, upload its PDFs, and ask questions about them.
          </p>
          <Button className="mt-6" onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" aria-hidden />
            Create your first workspace
          </Button>
        </div>
      )}

      {workspaces && workspaces.length >= SEARCH_FROM && (
        <div className="relative mt-8 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
          <Input
            type="search"
            aria-label="Search workspaces"
            placeholder="Search by name or description"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
          />
        </div>
      )}

      {q && shown?.length === 0 && (
        <p className="mt-8 text-sm text-muted">
          No workspace matches “{query.trim()}”.{' '}
          <button onClick={() => setQuery('')} className={`rounded font-medium text-primary-text hover:underline ${focusRing}`}>
            Clear search
          </button>
        </p>
      )}

      {shown && shown.length > 0 && (
        <ul className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-3 ${workspaces && workspaces.length >= SEARCH_FROM ? 'mt-6' : 'mt-8'}`}>
          {shown.map((ws) => (
            <WorkspaceCard key={ws.id} workspace={ws} onUpdated={updated} onDeleted={removed} />
          ))}
        </ul>
      )}
    </div>
  )
}

function CreateWorkspaceForm({ onCreated, onCancel }: { onCreated: (ws: Workspace) => void; onCancel: () => void }) {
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create workspace.')
      setSaving(false)
    }
  }

  return (
    <Card className="mt-6 p-5">
      <form onSubmit={submit} onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
        <h2 className="text-base font-semibold text-fg">New workspace</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium text-fg">Name</span>
            <Input
              aria-label="Workspace name"
              placeholder="e.g. Sharma v. State"
              required
              autoFocus
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5"
            />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-fg">
              Description <span className="font-normal text-subtle">(optional)</span>
            </span>
            <Input
              aria-label="Description"
              placeholder="e.g. Bail appeal, High Court"
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1.5"
            />
          </label>
        </div>
        {error && <ErrorMessage className="mt-3">{error}</ErrorMessage>}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={!name.trim()}>
            Create workspace
          </Button>
        </div>
      </form>
    </Card>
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

  if (mode === 'edit') {
    return (
      <li>
        <Card className="h-full p-5">
          <form onSubmit={save} onKeyDown={(e) => e.key === 'Escape' && cancelEdit()} className="space-y-3">
            <Input aria-label="Workspace name" required autoFocus maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
            <Input
              aria-label="Description"
              placeholder="Description (optional)"
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            {error && <ErrorMessage>{error}</ErrorMessage>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={cancelEdit}>
                Cancel
              </Button>
              <Button type="submit" size="sm" loading={busy} disabled={!name.trim()}>
                Save
              </Button>
            </div>
          </form>
        </Card>
      </li>
    )
  }

  return (
    <li>
      {/* The whole card is clickable: the title link is stretched over it
          (after:inset-0), and the menu sits above it (z-10) so it stays usable. */}
      <Card className="group relative flex h-full flex-col p-5 transition-shadow hover:border-primary/40 hover:shadow-md">
        <div className="flex items-start justify-between gap-3">
          <Monogram name={workspace.name} />
          {mode === 'view' && (
            <div className="relative z-10">
              <Menu
                label={`Options for ${workspace.name}`}
                items={[
                  { label: 'Rename', icon: <Pencil className="h-4 w-4" aria-hidden />, onSelect: () => setMode('edit') },
                  { label: 'Delete', icon: <Trash2 className="h-4 w-4" aria-hidden />, danger: true, onSelect: () => setMode('confirmDelete') },
                ]}
              />
            </div>
          )}
        </div>

        <Link
          to={`/workspaces/${workspace.id}`}
          className={`mt-4 rounded text-lg font-semibold text-fg after:absolute after:inset-0 after:rounded-xl group-hover:text-primary-text ${focusRing}`}
        >
          {workspace.name}
        </Link>
        {workspace.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{workspace.description}</p>}

        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-4 text-xs text-subtle">
          <span className="inline-flex items-center gap-1">
            <FileText className="h-3.5 w-3.5" aria-hidden />
            {plural(workspace.document_count, 'document')}
          </span>
          <span className="inline-flex items-center gap-1">
            <MessageSquare className="h-3.5 w-3.5" aria-hidden />
            {plural(workspace.chat_count, 'chat')}
          </span>
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden />
            {formatDate(workspace.created_at)}
          </span>
        </div>

        {mode === 'confirmDelete' && (
          // Asked in place rather than with a browser popup: the warning
          // spells out that documents and chats go too, which can't be undone.
          <div className="relative z-10 mt-4 rounded-lg bg-danger-soft p-3 text-sm text-danger-text">
            <p>Delete this workspace with all its documents and chats? This cannot be undone.</p>
            {error && <p className="mt-1 font-medium">{error}</p>}
            <div className="mt-3 flex gap-2">
              <Button variant="danger" size="sm" loading={busy} onClick={remove}>
                Delete workspace
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setMode('view')}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </Card>
    </li>
  )
}
