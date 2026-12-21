import { useCallback, useEffect, useState } from 'react'
import { CalendarDays, FileText, MessageSquare } from 'lucide-react'
import { useParams, useSearchParams } from 'react-router'
import { api } from '../api/client'
import type { Workspace } from '../api/types'
import { ChatPanel } from '../components/ChatPanel'
import { DocumentsPanel } from '../components/DocumentsPanel'
import { TimelinePanel } from '../components/TimelinePanel'
import { focusRing } from '../components/styles'
import { ErrorMessage } from '../components/ui'
import { useDocumentTitle } from '../lib/useDocumentTitle'

type Tab = 'chat' | 'documents' | 'timeline'

// One workspace: Chat, Timeline and Documents tabs. The two that are read come
// first; Documents is mostly visited once, to upload.
export function WorkspacePage() {
  const { workspaceId } = useParams()
  // The sidebar goes straight from one case to another. The key makes React
  // start fresh each time; otherwise the previous case's name, messages or
  // half-typed question would linger under the new one.
  return <WorkspaceView key={workspaceId} workspaceId={workspaceId!} />
}

function WorkspaceView({ workspaceId }: { workspaceId: string }) {
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  useDocumentTitle(workspace?.name)
  const [documentCount, setDocumentCount] = useState(0)
  const [readingCount, setReadingCount] = useState(0) // documents not searchable yet
  const [error, setError] = useState<string | null>(null)

  // The tab is part of the URL (?tab=documents) so refresh and Back keep it.
  const [searchParams, setSearchParams] = useSearchParams()
  const param = searchParams.get('tab')
  const tab: Tab = param === 'documents' || param === 'timeline' ? param : 'chat'
  // Only "tab" changes: ?chat=12 stays, so coming back reopens the same chat.
  const showTab = useCallback(
    (t: Tab) =>
      setSearchParams((params) => {
        if (t === 'chat') params.delete('tab')
        else params.set('tab', t)
        return params
      }),
    [setSearchParams],
  )
  const showDocuments = useCallback(() => showTab('documents'), [showTab])
  const showTimeline = useCallback(() => showTab('timeline'), [showTab])

  const onDocumentsChange = useCallback((count: number, reading: number) => {
    setDocumentCount(count)
    setReadingCount(reading)
  }, [])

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
    // The chat fills the window exactly, so only the messages scroll and the
    // question box is always in reach. Documents scroll like a normal page.
    <div
      className={`mx-auto flex max-w-7xl flex-col px-4 pb-4 sm:px-6 lg:px-8 ${
        tab === 'chat' ? 'h-[calc(100dvh-3.5rem)] min-h-64 pt-3 md:pt-5 lg:h-dvh short:pt-2' : 'pt-5'
      }`}
    >
      {error && <ErrorMessage className="mt-4">{error}</ErrorMessage>}
      {!workspace && !error && <div className="mt-4 h-10 w-64 animate-pulse rounded-lg bg-surface-2" />}
      {workspace && (
        <>
          {/* In the chat, phones show less of this, to leave room for the messages.
              sr-only: still read out by screen readers. */}
          <h1 className={`truncate font-serif font-semibold tracking-tight text-fg ${tab === 'chat' ? 'text-xl md:text-2xl short:sr-only' : 'text-2xl'}`}>
            {workspace.name}
          </h1>
          {workspace.description && <p className={`mt-0.5 truncate text-sm text-muted ${tab === 'chat' ? 'max-md:hidden short:hidden' : ''}`} title={workspace.description}>{workspace.description}</p>}

          <nav className={`flex shrink-0 gap-6 border-b border-line ${tab === 'chat' ? 'mt-2 md:mt-4 short:mt-0' : 'mt-4'}`} role="tablist">
            <button role="tab" aria-selected={tab === 'chat'} onClick={() => showTab('chat')} className={tabClass('chat')}>
              <MessageSquare className="h-4 w-4" aria-hidden />
              Chat
            </button>
            <button role="tab" aria-selected={tab === 'timeline'} onClick={() => showTab('timeline')} className={tabClass('timeline')}>
              <CalendarDays className="h-4 w-4" aria-hidden />
              Timeline
            </button>
            <button role="tab" aria-selected={tab === 'documents'} onClick={showDocuments} className={tabClass('documents')}>
              <FileText className="h-4 w-4" aria-hidden />
              Documents
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">{documentCount}</span>
            </button>
          </nav>

          {/* All tabs stay in the page and the closed ones are only hidden.
              Removing them would throw away a half-typed question, the answer
              being written, or the progress and errors of an upload. */}
          <div role="tabpanel" aria-label="Chat" className={tab === 'chat' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
            <ChatPanel
              workspaceId={workspace.id}
              visible={tab === 'chat'}
              documentCount={documentCount}
              readingCount={readingCount}
              onGoToDocuments={showDocuments}
              onGoToTimeline={showTimeline}
            />
          </div>
          <div role="tabpanel" aria-label="Timeline" className={tab === 'timeline' ? '' : 'hidden'}>
            <TimelinePanel
              workspaceId={workspace.id}
              visible={tab === 'timeline'}
              documentsKey={`${documentCount}-${readingCount}`}
              onGoToDocuments={showDocuments}
            />
          </div>
          <div role="tabpanel" aria-label="Documents" className={tab === 'documents' ? '' : 'hidden'}>
            <DocumentsPanel workspaceId={workspace.id} onChange={onDocumentsChange} onFilesDropped={showDocuments} />
          </div>
        </>
      )}
    </div>
  )
}
