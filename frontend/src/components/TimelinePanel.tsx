import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { CalendarDays, CheckCircle2, ChevronDown, FileText, Loader2, Pencil, Quote, Search, Trash2 } from 'lucide-react'
import { api } from '../api/client'
import type { Fact, Timeline, TimelineDocument } from '../api/types'
import { formatPartialDate, plural } from '../lib/format'
import { openDocument } from '../lib/openDocument'
import { focusRing, inputClass } from './styles'
import { Button, Card, ErrorMessage, Input } from './ui'

const POLL_MS = 3000

// With only a few facts, searching and jumping would be more than is needed.
const TOOLS_FROM = 10

// Where a year (or a fact that gets the focus) stops when it is scrolled to:
// below the search bar, which would otherwise cover it.
const JUMP_TARGET = 'scroll-mt-44 lg:scroll-mt-28'

// Every word must occur somewhere: in the fact, its quote, the file name or
// the date, written either way ("Mar 2021" or "March 2021").
function matches(fact: Fact, words: string[]): boolean {
  if (words.length === 0) return true
  const month = fact.date?.split('-')[1]
  const date = fact.date ? `${formatPartialDate(fact.date)} ${month ? MONTHS[Number(month) - 1] : ''}` : ''
  const all = `${fact.text} ${fact.quote} ${fact.filename} ${date}`.toLowerCase()
  return words.every((w) => all.includes(w))
}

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
  const [query, setQuery] = useState('')
  const [managing, setManaging] = useState<boolean | null>(null) // null = the user has not opened or closed the list
  const listId = useId()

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

  // The fact to go to once its form is closed: a corrected date can move it to
  // another year, where the user would have to look for it.
  const [focusId, setFocusId] = useState<number | null>(null)
  const search = (text: string) => {
    setFocusId(null) // or a fact that appears again would take the focus away from the search box
    setQuery(text)
  }
  const list = { workspaceId, focusId, onFocus: setFocusId, onChanged: load }

  // Reading takes minutes, so look for new facts while the tab is open.
  const running = timeline?.documents.some(isRunning) ?? false
  useEffect(() => {
    if (!running || !visible) return
    const timer = setInterval(load, POLL_MS)
    return () => clearInterval(timer)
  }, [running, visible, load])

  const change = async (documentId: number, method: 'POST' | 'DELETE') => {
    setError(null)
    setManaging(true) // someone working in the list: don't fold it when facts arrive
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
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const facts = timeline.facts.filter((f) => (filter === null || f.document_id === filter) && matches(f, words))
  const dated = facts.filter((f) => f.date)
  const undated = facts.filter((f) => !f.date)
  const years = [...new Set(dated.map((f) => f.date!.slice(0, 4)))]

  const count = (test: (d: TimelineDocument) => boolean) => timeline.documents.filter(test).length
  const reading = count(isRunning)
  const paused = count((d) => d.status === 'paused')
  // People come back for the facts, so the list of documents is folded away
  // once there are any, unless the user has opened or closed it.
  const listOpen = managing ?? timeline.facts.length === 0

  return (
    <section className="mt-6 space-y-6 pb-8">
      <Card>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
          <h2 className="text-sm font-medium text-fg">
            {count((d) => d.status === 'ready')} of {plural(timeline.documents.length, 'document')} read
          </h2>
          {reading > 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              Reading {reading} more…
            </span>
          )}
          {paused > 0 && <span className="text-xs font-medium text-warning-text">{paused} paused</span>}
          <Button
            variant="ghost"
            size="sm"
            className="-my-1 ml-auto"
            aria-expanded={listOpen}
            aria-controls={listId}
            onClick={() => setManaging(!listOpen)}
          >
            {listOpen ? 'Hide documents' : 'Manage documents'}
            <ChevronDown className={`h-4 w-4 transition-transform ${listOpen ? 'rotate-180' : ''}`} aria-hidden />
          </Button>
        </div>
        <div id={listId} className={listOpen ? '' : 'hidden'}>
          <p className="border-t border-line px-4 py-3 text-sm text-muted">
            {timeline.uses_cloud
              ? 'Reading a document sends its whole text to the AI service, not just a few passages as in the chat. Leave out anything too confidential for that.'
              : 'Documents are read by the AI model on this server. Their text stays here, but it can take a long time.'}
          </p>
          <ul className="divide-y divide-line border-t border-line">
            {timeline.documents.map((d) => (
              <DocumentRow
                key={d.document_id}
                doc={d}
                count={timeline.facts.filter((f) => f.document_id === d.document_id).length}
                corrected={timeline.facts.filter((f) => f.document_id === d.document_id && f.original).length}
                onStart={() => change(d.document_id, 'POST')}
                onRemove={() => change(d.document_id, 'DELETE')}
              />
            ))}
          </ul>
        </div>
      </Card>

      {error && <ErrorMessage>{error}</ErrorMessage>}

      {timeline.facts.length > 0 && (
        <>
          <p className="text-sm text-muted">Written by AI and not always complete. Check the page before relying on an entry, and correct it if it is wrong: the chat uses your corrections.</p>

          {/* Stays in view while the facts scroll, below the top bar on phones. */}
          {(timeline.facts.length >= TOOLS_FROM || withFacts.length > 1) && (
            <div className="sticky top-14 z-10 -mx-4 space-y-2 border-b border-line bg-canvas px-4 py-3 sm:-mx-6 sm:px-6 lg:top-0 lg:mx-0 lg:px-0">
              <div className="flex gap-2">
                <div className="relative min-w-0 flex-1 sm:max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
                  <Input type="search" aria-label="Search the timeline" placeholder="Search" value={query} onChange={(e) => search(e.target.value)} className="pl-9" />
                </div>
                {withFacts.length > 1 && (
                  <select
                    aria-label="Show facts from"
                    value={filter ?? ''}
                    onChange={(e) => setOnly(e.target.value ? Number(e.target.value) : null)}
                    className={`w-36 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg pointer-coarse:text-base sm:w-auto sm:max-w-xs ${focusRing}`}
                  >
                    <option value="">All documents</option>
                    {withFacts.map((d) => (
                      <option key={d.document_id} value={d.document_id}>
                        {d.filename}
                      </option>
                    ))}
                  </select>
                )}
                <p role="status" className="hidden self-center text-sm text-subtle sm:block">
                  {facts.length < timeline.facts.length && `${facts.length} of ${timeline.facts.length} entries`}
                </p>
              </div>
              {years.length + (undated.length ? 1 : 0) > 1 && (
                <nav aria-label="Jump to a year" className="-m-1 flex gap-1.5 overflow-x-auto p-1">
                  {years.map((year) => (
                    <JumpButton key={year} to={`year-${year}`}>
                      {year}
                    </JumpButton>
                  ))}
                  {undated.length > 0 && <JumpButton to="year-none">No date</JumpButton>}
                </nav>
              )}
            </div>
          )}

          {facts.length === 0 && (
            <p className="text-sm text-muted">
              No entry matches “{query.trim()}”.{' '}
              <button onClick={() => search('')} className={`rounded font-medium text-primary-text hover:underline ${focusRing}`}>
                Clear search
              </button>
            </p>
          )}
          {years.map((year) => (
            <div key={year} id={`year-${year}`} className={JUMP_TARGET}>
              <h2 className="font-serif text-lg font-semibold text-fg">{year}</h2>
              <FactList facts={dated.filter((f) => f.date!.startsWith(year))} {...list} />
            </div>
          ))}
          {undated.length > 0 && (
            <div id="year-none" className={JUMP_TARGET}>
              <h2 className="font-serif text-lg font-semibold text-fg">Other facts, without a date</h2>
              <FactList facts={undated} {...list} />
            </div>
          )}
        </>
      )}
    </section>
  )
}

function JumpButton({ to, children }: { to: string; children: string }) {
  return (
    <button
      onClick={() => document.getElementById(to)?.scrollIntoView({ block: 'start' })}
      className={`shrink-0 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-muted hover:border-primary/50 hover:text-fg pointer-coarse:py-2 ${focusRing}`}
    >
      {children}
    </button>
  )
}

function DocumentRow({
  doc,
  count,
  corrected,
  onStart,
  onRemove,
}: {
  doc: TimelineDocument
  count: number
  corrected: number // facts the user corrected
  onStart: () => Promise<void>
  onRemove: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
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
            // The AI's facts can be read again; the user's own work can't.
            onClick={() => (corrected ? setConfirming(true) : run(onRemove))}
            disabled={busy}
            aria-label={`${isRunning(doc) ? 'Stop reading' : 'Remove'} ${doc.filename}`}
            title={isRunning(doc) ? 'Stop and remove from the timeline' : 'Remove from the timeline (the document stays)'}
            className={`rounded-lg p-1.5 text-subtle hover:bg-danger-soft hover:text-danger-text ${focusRing}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>
      {confirming && corrected > 0 && (
        <div role="alert" className="ml-7 mt-2 flex flex-wrap items-center gap-2 text-sm text-fg">
          <p className="w-full">This also deletes your {plural(corrected, 'correction')}. Corrections do not come back when the document is read again.</p>
          <Button variant="danger" size="sm" loading={busy} onClick={() => run(onRemove).then(() => setConfirming(false))}>
            Remove all facts
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </div>
      )}
      {doc.note && <p className="ml-7 mt-1 text-xs text-warning-text">{doc.note}</p>}
    </li>
  )
}

interface FactListProps {
  workspaceId: number
  focusId: number | null
  onFocus: (factId: number | null) => void
  onChanged: () => Promise<void>
}

function FactList({ facts, ...props }: { facts: Fact[] } & FactListProps) {
  return (
    <ol className="mt-3 space-y-3 border-l-2 border-line pl-5">
      {facts.map((f) => (
        <FactItem key={f.id} fact={f} {...props} />
      ))}
    </ol>
  )
}

function FactItem({ fact, workspaceId, focusId, onFocus, onChanged }: { fact: Fact } & FactListProps) {
  const [editing, setEditing] = useState(false)
  const [showQuote, setShowQuote] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const link = `inline-flex min-w-0 items-center gap-1 rounded py-1.5 text-subtle pointer-coarse:py-2.5 hover:text-primary-text ${focusRing}`

  const open = async () => {
    setError(null)
    try {
      await openDocument(workspaceId, fact.document_id, fact.page_number)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the document.')
    }
  }

  const item = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (editing || focusId !== fact.id) return
    item.current?.focus()
    onFocus(null)
  }, [editing, focusId, fact.id, onFocus])

  if (editing) {
    const close = () => {
      setEditing(false)
      onFocus(fact.id)
    }
    return (
      <li>
        <FactForm fact={fact} workspaceId={workspaceId} onClose={close} onChanged={onChanged} />
      </li>
    )
  }

  return (
    <li ref={item} tabIndex={-1} className={`rounded ${JUMP_TARGET} ${focusRing}`}>
      {fact.date && (
        <p className="flex items-center gap-1.5 text-sm font-medium text-primary-text">
          <CalendarDays className="h-3.5 w-3.5" aria-hidden />
          <time dateTime={fact.date}>{formatPartialDate(fact.date)}</time>
        </p>
      )}
      <p className="mt-0.5 text-fg">{fact.text}</p>
      <div className="flex flex-wrap items-center gap-x-4 text-xs">
        <button onClick={open} title="Open this page in the PDF" className={link}>
          <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate">{fact.filename}</span>
          <span className="shrink-0">· p. {fact.page_number}</span>
        </button>
        <button onClick={() => setShowQuote(!showQuote)} aria-expanded={showQuote} className={link}>
          <Quote className="h-3.5 w-3.5" aria-hidden />
          {showQuote ? 'Hide quote' : 'Show quote'}
        </button>
        <button onClick={() => setEditing(true)} aria-label={`Edit: ${fact.text}`} className={link}>
          <Pencil className="h-3.5 w-3.5" aria-hidden />
          Edit
        </button>
        {fact.original && <span className="font-medium text-primary-text">Edited by you</span>}
      </div>
      {showQuote && <blockquote className="mt-2 rounded-lg border-l-4 border-primary bg-surface-2 px-4 py-2 text-sm text-muted">{fact.quote}</blockquote>}
      {error && <p role="alert" className="mt-1 text-xs text-danger-text">{error}</p>}
    </li>
  )
}

const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString('en-IN', { month: 'long' }))

// Day, month and year are separate fields because documents often give only a
// month or a year, which the browser's own date picker can't hold.
function FactForm({ fact, workspaceId, onClose, onChanged }: { fact: Fact; workspaceId: number; onClose: () => void; onChanged: () => Promise<void> }) {
  const id = useId()
  const [text, setText] = useState(fact.text)
  const [parts, setParts] = useState(() => {
    const [year = '', month = '', day = ''] = fact.date?.split('-') ?? []
    return { year, month, day: day.replace(/^0/, '') }
  })
  const [busy, setBusy] = useState<'save' | 'delete' | 'restore' | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const part = (name: keyof typeof parts) => ({
    value: parts[name],
    onChange: (e: { target: { value: string } }) => setParts({ ...parts, [name]: e.target.value.trim() }),
  })

  const send = async (action: 'save' | 'delete' | 'restore', version?: { text: string; date: string | null }) => {
    setError(null)
    setBusy(action)
    try {
      await api<void>(`/workspaces/${workspaceId}/documents/${fact.document_id}/facts/${fact.id}`, {
        method: version ? 'PUT' : 'DELETE',
        body: version && JSON.stringify(version),
      })
      await onChanged()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work. Please try again.')
      setBusy(null)
    }
  }

  const save = (e: FormEvent) => {
    e.preventDefault()
    const { year, month, day } = parts
    if (year && !/^[12]\d{3}$/.test(year)) return setError('Write the year with four digits, for example 2021.')
    if (month && !year) return setError('Add the year, or clear the month.')
    if (day && !month) return setError('Choose the month, or clear the day.')
    if (day && !/^\d{1,2}$/.test(day)) return setError('Write the day as a number, for example 19.')
    if (day && new Date(Number(year), Number(month) - 1, Number(day)).getMonth() !== Number(month) - 1) return setError('This date does not exist.')
    send('save', { text, date: [year, month, day && day.padStart(2, '0')].filter(Boolean).join('-') || null })
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-lg border border-line bg-surface p-4">
      <div>
        <label htmlFor={`${id}-text`} className="block text-sm font-medium text-fg">
          Fact
        </label>
        <textarea id={`${id}-text`} autoFocus required maxLength={1000} rows={3} value={text} onChange={(e) => setText(e.target.value)} className={`mt-1.5 ${inputClass}`} />
      </div>
      <fieldset>
        <legend className="text-sm font-medium text-fg">Date</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          <div className="w-16">
            <Input aria-label="Day" placeholder="Day" inputMode="numeric" maxLength={2} {...part('day')} />
          </div>
          <div className="w-36">
            <select aria-label="Month" className={inputClass} {...part('month')}>
              <option value="">Month</option>
              {MONTHS.map((name, i) => (
                <option key={name} value={String(i + 1).padStart(2, '0')}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div className="w-20">
            <Input aria-label="Year" placeholder="Year" inputMode="numeric" maxLength={4} {...part('year')} />
          </div>
        </div>
        <p className="mt-1 text-xs text-subtle">Leave out what the document does not say.</p>
      </fieldset>
      <p className="text-sm text-muted">
        The document says (p. {fact.page_number}): “{fact.quote}”
      </p>
      {fact.original && (
        <p className="text-sm text-muted">
          The AI wrote: “{fact.original.text}” {fact.original.date ? `(${formatPartialDate(fact.original.date)})` : '(no date)'}
        </p>
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex flex-wrap gap-2">
        {confirming ? (
          <>
            <p className="w-full text-sm text-fg">Delete this fact? Only reading the document again can bring it back.</p>
            <Button type="button" variant="danger" size="sm" loading={busy === 'delete'} disabled={busy !== null} onClick={() => send('delete')}>
              Delete fact
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={busy !== null} onClick={() => setConfirming(false)}>
              Keep it
            </Button>
          </>
        ) : (
          <>
            <Button type="submit" size="sm" loading={busy === 'save'} disabled={busy !== null || !text.trim()}>
              Save
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={busy !== null} onClick={onClose}>
              Cancel
            </Button>
            {fact.original && (
              <Button type="button" variant="ghost" size="sm" loading={busy === 'restore'} disabled={busy !== null} onClick={() => send('restore', fact.original!)}>
                Use the AI's version
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => setConfirming(true)}>
              Delete
            </Button>
          </>
        )}
      </div>
    </form>
  )
}
