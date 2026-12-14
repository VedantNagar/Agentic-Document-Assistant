import { useCallback, useEffect, useState } from 'react'
import { ChevronRight, FileText, MessageSquare } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router'
import { api } from '../api/client'
import type { Workspace } from '../api/types'
import { AppLayout } from '../components/AppLayout'
import { ChatPanel } from '../components/ChatPanel'
import { DocumentsPanel } from '../components/DocumentsPanel'
import { focusRing } from '../components/styles'
import { ErrorMessage } from '../components/ui'
import { useDocumentTitle } from '../lib/useDocumentTitle'

type Tab = 'chat' | 'documents'

// One workspace: a Chat tab and a Documents tab.
export function WorkspacePage() {
  const { workspaceId } = useParams()
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  useDocumentTitle(workspace?.name)
  const [documentCount, setDocumentCount] = useState(0)
  const [error, setError] = useState<string | null>(null)

  // The tab is part of the URL (?tab=documents) so refresh and Back keep it.
  const [searchParams, setSearchParams] = useSearchParams()
  const tab: Tab = searchParams.get('tab') === 'documents' ? 'documents' : 'chat'
  const showDocuments = useCallback(() => setSearchParams({ tab: 'documents' }), [setSearchParams])

  useEffect(() => {
    // The backend answers 404 for a workspace that isn't ours, so a user
    // typing another id into the URL just sees "not found".
    api<Workspace>(`/workspaces/${workspaceId}`)
      .then((ws) => {
        setWorkspace(ws)
        setDocumentCount(ws.document_count)
      })
      .catch((err) => setError(err.message))
  }, [workspaceId])

  const tabClass = (t: Tab) =>
    `inline-flex items-center gap-2 border-b-2 px-1 pb-3 text-sm font-medium transition-colors ${focusRing} ${
      tab === t ? 'border-primary text-fg' : 'border-transparent text-subtle hover:text-fg'
    }`

  return (
    <AppLayout wide>
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm text-subtle">
        <Link to="/" className={`rounded hover:text-fg ${focusRing}`}>
          ← All workspaces
        </Link>
        {workspace && (
          <>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            <span className="truncate text-muted">{workspace.name}</span>
          </>
        )}
      </nav>

      {error && <ErrorMessage className="mt-4">{error}</ErrorMessage>}
      {!workspace && !error && <div className="mt-4 h-10 w-64 animate-pulse rounded-lg bg-surface-2" />}
      {workspace && (
        <>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-fg">{workspace.name}</h1>
          {workspace.description && <p className="mt-1 text-muted">{workspace.description}</p>}

          <nav className="mt-6 flex gap-6 border-b border-line" role="tablist">
            <button role="tab" aria-selected={tab === 'chat'} onClick={() => setSearchParams({})} className={tabClass('chat')}>
              <MessageSquare className="h-4 w-4" aria-hidden />
              Chat
            </button>
            <button role="tab" aria-selected={tab === 'documents'} onClick={showDocuments} className={tabClass('documents')}>
              <FileText className="h-4 w-4" aria-hidden />
              Documents
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">{documentCount}</span>
            </button>
          </nav>

          {tab === 'chat' ? (
            <ChatPanel workspaceId={workspace.id} documentCount={documentCount} onGoToDocuments={showDocuments} />
          ) : (
            <DocumentsPanel workspaceId={workspace.id} onCountChange={setDocumentCount} />
          )}
        </>
      )}
    </AppLayout>
  )
}
