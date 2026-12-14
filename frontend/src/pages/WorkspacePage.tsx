import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { api } from '../api/client'
import type { Workspace } from '../api/types'
import { AppLayout } from '../components/AppLayout'
import { ChatPanel } from '../components/ChatPanel'
import { DocumentsPanel } from '../components/DocumentsPanel'

type Tab = 'chat' | 'documents'

// One workspace: a Chat tab and a Documents tab.
export function WorkspacePage() {
  const { workspaceId } = useParams()
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [error, setError] = useState<string | null>(null)

  // The tab is part of the URL (?tab=documents) so refresh and Back keep it.
  const [searchParams, setSearchParams] = useSearchParams()
  const tab: Tab = searchParams.get('tab') === 'documents' ? 'documents' : 'chat'

  useEffect(() => {
    // The backend answers 404 for a workspace that isn't ours, so a user
    // typing another id into the URL just sees "not found".
    api<Workspace>(`/workspaces/${workspaceId}`)
      .then(setWorkspace)
      .catch((err) => setError(err.message))
  }, [workspaceId])

  const tabClass = (t: Tab) =>
    `border-b-2 px-4 py-2 text-sm font-medium ${
      tab === t ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'
    }`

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

          <nav className="mt-4 flex border-b border-slate-200" role="tablist">
            <button role="tab" aria-selected={tab === 'chat'} onClick={() => setSearchParams({})} className={tabClass('chat')}>
              Chat
            </button>
            <button role="tab" aria-selected={tab === 'documents'} onClick={() => setSearchParams({ tab: 'documents' })} className={tabClass('documents')}>
              Documents
            </button>
          </nav>

          {tab === 'chat' ? <ChatPanel workspaceId={workspace.id} /> : <DocumentsPanel workspaceId={workspace.id} />}
        </>
      )}
    </AppLayout>
  )
}
