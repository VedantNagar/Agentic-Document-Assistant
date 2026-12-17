import { useCallback, useEffect, useRef, useState } from 'react'
import { CalendarDays, CheckCircle2, FileText, Loader2, Quote, Trash2 } from 'lucide-react'
import { api } from '../api/client'
import type { Fact, Timeline, TimelineDocument } from '../api/types'
import { formatPartialDate, plural } from '../lib/format'
import { openDocument } from '../lib/openDocument'
import { focusRing } from './styles'
import { Button, Card, ErrorMessage } from './ui'

const POLL_MS = 3000

const isRunning = (d: TimelineDocument) => d.status === 'queued' || d.status === 'reading'

// What happened when, from all documents of a case. Each document is read once
// from start to end, so this finds what a chat answer (a few passages) can't.
export function TimelinePanel({
  workspaceId,
  visible,
  documentsKey,
  onGoToDocuments,
}: {
  workspaceId: number
  visible: boolean
  documentsKey: string // changes when a document is added, ready or deleted
  onGoToDocuments: () => void
}) {
  const [timeline, setTimeline] = useState<Timeline | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [only, setOnly] = useState<number | null>(null) // show one document; null = all

  // Only the answer to the newest request counts. An older one arriving late
  // would bring back facts that were just removed.
  const requests = useRef(0)
  const load = useCallback(() => {
    const request = ++requests.current
    return api<Timeline>(`/workspaces/${workspaceId}/timeline`)
      .then((t) => {
        if (request !== requests.current) return
        setTimeline(t)
        setError(null)
      })
      .catch((err) => {
        if (request === requests.current) setError(err.message)
      })
  }, [workspaceId])

  // Nothing is requested until the tab is opened; then again after changes.
  useEffect(() => {
    if (visible) load()
  }, [visible, documentsKey, load])

  // Reading takes minutes, so look for new facts while the tab is open.
  const running = timeline?.documents.some(isRunning) ?? false
  useEffect(() => {
    if (!running || !visible) return
    const timer = setInterval(load, POLL_MS)
    return () => clearInterval(timer)
  }, [running, visible, load])

  const change = async (documentId: number, method: 'POST' | 'DELETE') => {
    setError(null)
    try {
      await api<void>(`/workspaces/${workspaceId}/documents/${documentId}/timeline`, { method })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work. Please try again.')
      return
    }
    await load()
  }

  if (!timeline) {
    return error ? (
      <ErrorMessage className="mt-6">{error}</ErrorMessage>
    ) : (
      <div className="mt-6 h-32 animate-pulse rounded-xl border border-line bg-surface" />
    )
  }

  if (timeline.documents.length === 0) {
    return (
      <div className="mt-16 text-center">
        <p className="text-sm text-muted">Upload a document first. Then its dates and facts can be listed here.</p>
        <Button variant="secondary" className="mt-4" onClick={onGoToDocuments}>
          Go to Documents
        </Button>
      </div>
    )
  }

  const withFacts = timeline.documents.filter((d) => timeline.facts.some((f) => f.document_id === d.document_id))
  // The chosen document may have been deleted since.
  const filter = withFacts.some((d) => d.document_id === only) ? only : null
  const facts = timeline.facts.filter((f) => filter === null || f.document_id === filter)
  const dated = facts.filter((f) => f.date)
  const undated = facts.filter((f) => !f.date)
  const years = [...new Set(dated.map((f) => f.date!.slice(0, 4)))]

  return (
    <section className="mt-6 space-y-6 pb-8">
      <Card>
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-sm font-medium text-fg">Documents to include</h2>
          <p className="mt-1 text-sm text-muted">
            {timeline.uses_cloud
              ? 'Reading a document sends its whole text to the AI service, not just a few passages as in the chat. Leave out anything too confidential for that.'
              : 'Documents are read by the AI model on this server. Their text stays here, but it can take a long time.'}
          </p>
        </div>
        {/* Scrolls by itself, so many documents don't push the timeline away. */}
        <ul className="max-h-72 divide-y divide-line overflow-y-auto">
          {timeline.documents.map((d) => (
            <DocumentRow
              key={d.document_id}
              doc={d}
              count={timeline.facts.filter((f) => f.document_id === d.document_id).length}
              onStart={() => change(d.document_id, 'POST')}
              onRemove={() => change(d.document_id, 'DELETE')}
            />
          ))}
        </ul>
      </Card>

      {error && <ErrorMessage>{error}</ErrorMessage>}

      {timeline.facts.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">Written by AI and not always complete. Check the page before relying on an entry.</p>
            {withFacts.length > 1 && (
              <select
                aria-label="Show facts from"
                value={filter ?? ''}
                onChange={(e) => setOnly(e.target.value ? Number(e.target.value) : null)}
                className={`max-w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-fg pointer-coarse:text-base ${focusRing}`}
              >
                <option value="">All documents</option>
                {withFacts.map((d) => (
                  <option key={d.document_id} value={d.document_id}>
                    {d.filename}
                  </option>
                ))}
              </select>
            )}
          </div>

          {years.map((year) => (
            <div key={year}>
              <h2 className="font-serif text-lg font-semibold text-fg">{year}</h2>
              <FactList facts={dated.filter((f) => f.date!.startsWith(year))} workspaceId={workspaceId} />
            </div>
          ))}
          {undated.length > 0 && (
            <div>
              <h2 className="font-serif text-lg font-semibold text-fg">Other facts, without a date</h2>
              <FactList facts={undated} workspaceId={workspaceId} />
            </div>
          )}
        </>
      )}
    </section>
  )
}

function DocumentRow({
  doc,
  count,
  onStart,
  onRemove,
}: {
  doc: TimelineDocument
  count: number
  onStart: () => Promise<void>
  onRemove: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    await action()
    setBusy(false)
  }

  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        <FileText className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-sm text-fg" title={doc.filename}>
          {doc.filename}
        </span>
        {doc.status === 'unavailable' && <span className="text-xs text-subtle">Not ready yet</span>}
        {doc.status === 'none' && (
          <Button size="sm" variant="secondary" loading={busy} onClick={() => run(onStart)} aria-label={`Read ${doc.filename}`}>
            Read document
          </Button>
        )}
        {doc.status === 'queued' && <span className="text-xs text-muted">Waiting its turn…</span>}
        {doc.status === 'reading' && (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            {/* A part can take a minute; "part 1 of 7" says more than a long 0%. */}
            {doc.total_parts ? `Reading part ${Math.min(doc.done_parts + 1, doc.total_parts)} of ${doc.total_parts}…` : 'Reading…'}
          </span>
        )}
        {doc.status === 'paused' && (
          <Button size="sm" variant="secondary" loading={busy} onClick={() => run(onStart)} aria-label={`Continue ${doc.filename}`}>
            Continue
          </Button>
        )}
        {doc.status === 'ready' && (
          <span className="inline-flex items-center gap-1.5 text-xs text-success-text">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
            {count ? plural(count, 'fact') : 'No facts found'}
          </span>
        )}
        {doc.status !== 'none' && doc.status !== 'unavailable' && (
          <button
            onClick={() => run(onRemove)}
            disabled={busy}
            aria-label={`${isRunning(doc) ? 'Stop reading' : 'Remove'} ${doc.filename}`}
            title={isRunning(doc) ? 'Stop and remove from the timeline' : 'Remove from the timeline (the document stays)'}
            className={`rounded-lg p-1.5 text-subtle hover:bg-danger-soft hover:text-danger-text ${focusRing}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>
      {doc.note && <p className="ml-7 mt-1 text-xs text-warning-text">{doc.note}</p>}
    </li>
  )
}

function FactList({ facts, workspaceId }: { facts: Fact[]; workspaceId: number }) {
  return (
    <ol className="mt-3 space-y-4 border-l-2 border-line pl-5">
      {facts.map((f) => (
        <FactItem key={f.id} fact={f} workspaceId={workspaceId} />
      ))}
    </ol>
  )
}

function FactItem({ fact, workspaceId }: { fact: Fact; workspaceId: number }) {
  const [showQuote, setShowQuote] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const link = `inline-flex min-w-0 items-center gap-1 rounded text-subtle hover:text-primary-text ${focusRing}`

  const open = async () => {
    setError(null)
    try {
      await openDocument(workspaceId, fact.document_id, fact.page_number)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the document.')
    }
  }

  return (
    <li>
      {fact.date && (
        <p className="flex items-center gap-1.5 text-sm font-medium text-primary-text">
          <CalendarDays className="h-3.5 w-3.5" aria-hidden />
          <time dateTime={fact.date}>{formatPartialDate(fact.date)}</time>
        </p>
      )}
      <p className="mt-0.5 text-fg">{fact.text}</p>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <button onClick={open} title="Open this page in the PDF" className={link}>
          <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate">{fact.filename}</span>
          <span className="shrink-0">· p. {fact.page_number}</span>
        </button>
        <button onClick={() => setShowQuote(!showQuote)} aria-expanded={showQuote} className={link}>
          <Quote className="h-3.5 w-3.5" aria-hidden />
          {showQuote ? 'Hide quote' : 'Show quote'}
        </button>
      </div>
      {showQuote && <blockquote className="mt-2 rounded-lg border-l-4 border-primary bg-surface-2 px-4 py-2 text-sm text-muted">{fact.quote}</blockquote>}
      {error && <p role="alert" className="mt-1 text-xs text-danger-text">{error}</p>}
    </li>
  )
}
