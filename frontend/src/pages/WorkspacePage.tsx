import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api/client'
import type { Workspace } from '../api/types'
import { AppLayout } from '../components/AppLayout'
import { DocumentsPanel } from '../components/DocumentsPanel'

// One workspace: its documents now, the chat in step 5.
export function WorkspacePage() {
  const { workspaceId } = useParams()
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // The backend answers 404 for a workspace that isn't ours, so a user
    // typing another id into the URL just sees "not found".
    api<Workspace>(`/workspaces/${workspaceId}`)
      .then(setWorkspace)
      .catch((err) => setError(err.message))
  }, [workspaceId])

  return (
    <AppLayout>
      <Link to="/" className="text-sm text-slate-600 hover:underline">
        ← All workspaces
      </Link>
      {error && <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!workspace && !error && <p className="mt-4 text-slate-500">Loading…</p>}
      {workspace && (
        <>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900">{workspace.name}</h1>
          {workspace.description && <p className="mt-1 text-slate-600">{workspace.description}</p>}
          <DocumentsPanel workspaceId={workspace.id} />
        </>
      )}
    </AppLayout>
  )
}
