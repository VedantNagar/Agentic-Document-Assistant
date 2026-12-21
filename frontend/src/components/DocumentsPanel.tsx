import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, FileText, Loader2, RotateCw, Trash2, UploadCloud, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { api, ApiError, apiUpload } from '../api/client'
import type { DocumentInfo, DocumentStatus, Fact, Timeline } from '../api/types'
import { formatDate, formatDateTime, formatSize, plural } from '../lib/format'
import { openDocument } from '../lib/openDocument'
import { focusRing } from './styles'
import { Button, Card, ErrorMessage } from './ui'

// Same limit as the backend's MAX_DOCUMENT_SIZE_MB. Checked here only so the
// user hears about a too-big file instantly instead of after a long upload.
const MAX_SIZE_MB = 50
const POLL_MS = 2000

const isPending = (s: DocumentStatus) => s === 'uploaded' || s === 'processing'

// Check a file before sending it; returns the reason it can't be uploaded.
function rejectReason(file: File): string | null {
  if (!file.name.toLowerCase().endsWith('.pdf')) return 'Only PDF files can be uploaded.'
  if (file.size > MAX_SIZE_MB * 1024 * 1024) return `Larger than the ${MAX_SIZE_MB} MB limit.`
  return null
}

interface UploadItem {
  key: string
  name: string
  progress: number | null // percent sent; null = waiting for its turn
  error: string | null
  duplicate?: File // already in the workspace; kept here so it can be sent anyway
}

export function DocumentsPanel({
  workspaceId,
  onChange,
  onFilesDropped,
}: {
  workspaceId: number
  onChange: (count: number, reading: number) => void
  onFilesDropped: () => void
}) {
  const [documents, setDocuments] = useState<DocumentInfo[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [uploads, setUploads] = useState<UploadItem[]>([])
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  // Bumped on every local change (upload finished, document deleted). A list
  // request sent before such a change can answer after it; applying that
  // older list would make a just-uploaded document vanish (and stop polling)
  // or a deleted one reappear. Such stale answers are dropped and the list
  // is fetched again.
  const changes = useRef(0)

  const load = useCallback(function fetchList(): Promise<void> {
    const sentAt = changes.current
    return api<DocumentInfo[]>(`/workspaces/${workspaceId}/documents`)
      .then((docs) => {
        if (sentAt !== changes.current) return fetchList()
        setDocuments(docs)
        setLoadError(null)
      })
      .catch((err) => setLoadError(err.message))
  }, [workspaceId])

  useEffect(() => {
    load()
  }, [load])

  // Tell the page how many documents there are, and how many are still being
  // read: the tab shows the first, the chat warns about the second.
  const count = documents?.length
  const processing = documents?.filter((d) => isPending(d.status)).length ?? 0
  useEffect(() => {
    if (count !== undefined) onChange(count, processing)
  }, [count, processing, onChange])

  // Processing runs in the background on the server, so the upload request
  // returns before the document is searchable. While any document is still
  // pending we re-fetch the list every 2 s; once all are ready or failed the
  // interval is cleared and no more requests are made.
  const anyPending = processing > 0
  useEffect(() => {
    if (!anyPending) return
    const timer = setInterval(load, POLL_MS)
    return () => clearInterval(timer)
  }, [anyPending, load])

  const updateUpload = (key: string, change: Partial<UploadItem>) =>
    setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...change } : u)))

  const uploadFile = async (file: File, key: string, allowDuplicate: boolean) => {
    updateUpload(key, { progress: 0 })
    const form = new FormData()
    form.append('file', file)
    try {
      const doc = await apiUpload<DocumentInfo>(`/workspaces/${workspaceId}/documents${allowDuplicate ? '?allow_duplicate=true' : ''}`, form, (progress) => updateUpload(key, { progress }))
      changes.current++
      setDocuments((list) => [doc, ...(list ?? [])])
      setUploads((list) => list.filter((u) => u.key !== key)) // now shown in the list itself
    } catch (err) {
      // 409 = the same file is already here. Usually a mistake, so we ask first.
      const duplicate = err instanceof ApiError && err.status === 409 ? file : undefined
      updateUpload(key, { error: err instanceof Error ? err.message : 'Upload failed.', duplicate })
    }
  }

  // One at a time, also when more files are added meanwhile: a lawyer dropping
  // 20 PDFs shouldn't start 20 parallel uploads and OCR jobs on a small
  // server. Each file waits for the one before it.
  const queue = useRef(Promise.resolve())
  const enqueue = (file: File, key: string, allowDuplicate = false) => {
    queue.current = queue.current.then(() => uploadFile(file, key, allowDuplicate))
  }
  const uploadFiles = (files: File[]) => {
    const items = files.map((file) => ({ file, key: crypto.getRandomValues(new Uint32Array(2)).join('-'), error: rejectReason(file) }))
    setUploads((list) => [...list, ...items.map(({ file, key, error }) => ({ key, name: file.name, progress: null, error }))])
    for (const { file, key, error } of items) {
      if (!error) enqueue(file, key)
    }
  }

  // Files can be dropped anywhere on the page, on either tab. Dropping one
  // slightly beside a box would otherwise make the browser leave the app and
  // open the PDF itself. The ref gives the listeners the current function
  // without adding and removing them on every redraw.
  const onDropFiles = useRef<(files: File[]) => void>(() => {})
  useEffect(() => {
    onDropFiles.current = (files) => {
      onFilesDropped()
      uploadFiles(files)
    }
  })
  useEffect(() => {
    // Dragging selected text also fires these events; only files matter.
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (e.relatedTarget === null) setDragging(false) // left the window, not just an element
    }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setDragging(false)
      onDropFiles.current(Array.from(e.dataTransfer?.files ?? []))
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])

  // Closing or refreshing the page cancels an upload, so let the browser ask first.
  const uploading = uploads.some((u) => u.error === null)
  useEffect(() => {
    if (!uploading) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [uploading])

  const uploadAnyway = (key: string, file: File) => {
    updateUpload(key, { progress: null, error: null, duplicate: undefined })
    enqueue(file, key, true)
  }

  const updated = (doc: DocumentInfo) => {
    changes.current++
    setDocuments((list) => list?.map((d) => (d.id === doc.id ? doc : d)) ?? null)
  }

  const removed = (id: number) => {
    changes.current++
    setDocuments((list) => list?.filter((d) => d.id !== id) ?? null)
  }

  const slim = documents !== null && documents.length > 0

  return (
    <section className="mt-6 space-y-6">
      {dragging &&
        // Drawn over the whole page (a portal, as the tab itself may be hidden).
        createPortal(
          <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-canvas/80 p-6">
            <p className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-primary bg-primary-soft px-8 py-6 text-lg font-medium text-primary-text">
              <UploadCloud className="h-6 w-6" aria-hidden />
              Drop PDFs to add them to this workspace
            </p>
          </div>,
          document.body,
        )}

      {/* Large and inviting while there is nothing else to do here; a slim bar
          once there are documents, as those are then what people come for. */}
      <div
        className={`flex rounded-2xl border-2 border-dashed border-line bg-surface ${
          slim ? 'flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3' : 'flex-col items-center px-6 py-10 text-center'
        }`}
      >
        <span className={`flex shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-text ${slim ? 'h-10 w-10' : 'h-12 w-12'}`}>
          <UploadCloud className={slim ? 'h-5 w-5' : 'h-6 w-6'} aria-hidden />
        </span>
        <div className={slim ? 'min-w-0 flex-1 basis-48' : 'mt-3'}>
          {/* Files can't be dragged on a touch screen, so don't suggest it. */}
          <p className="font-medium text-fg pointer-coarse:hidden">Drag PDF files here</p>
          <p className="hidden font-medium text-fg pointer-coarse:block">{slim ? 'Add more PDF files' : 'Add PDF files'}</p>
          <p className="mt-0.5 text-xs text-subtle">PDF only, up to {MAX_SIZE_MB} MB each. Scanned PDFs are read with OCR.</p>
        </div>
        <Button type="button" variant="secondary" className={slim ? 'max-sm:w-full' : 'mt-4'} onClick={() => fileInput.current?.click()}>
          Choose files
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          aria-label="Upload PDF files"
          onChange={(e) => {
            uploadFiles(Array.from(e.target.files ?? []))
            e.target.value = '' // allow choosing the same file again
          }}
        />
      </div>

      {uploads.length > 0 && (
        <ul className="space-y-2">
          {uploads.map((u) => (
            <li key={u.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line bg-surface px-4 py-2.5 text-sm">
              <FileText className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-fg">{u.name}</span>
              {u.error ? (
                <>
                  {/* On phones the message gets a line of its own, below the name. */}
                  <span role="alert" className={`max-sm:order-last max-sm:w-full ${u.duplicate ? 'text-warning-text' : 'text-danger-text'}`}>
                    {u.error}
                  </span>
                  {u.duplicate && (
                    <Button variant="secondary" size="sm" className="max-sm:order-last" onClick={() => uploadAnyway(u.key, u.duplicate!)}>
                      Upload anyway
                    </Button>
                  )}
                  <button
                    onClick={() => setUploads((x) => x.filter((y) => y.key !== u.key))}
                    aria-label="Dismiss"
                    title="Dismiss"
                    className={`rounded p-1 text-subtle hover:bg-surface-2 hover:text-fg ${focusRing}`}
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                </>
              ) : (
                <UploadProgress name={u.name} progress={u.progress} />
              )}
            </li>
          ))}
        </ul>
      )}

      {loadError && <ErrorMessage>{loadError}</ErrorMessage>}
      {documents === null && !loadError && <div className="h-32 animate-pulse rounded-xl border border-line bg-surface" />}
      {documents?.length === 0 && uploads.length === 0 && (
        <p className="text-center text-sm text-muted">No documents yet. Upload a PDF to start asking questions about it.</p>
      )}

      {documents && documents.length > 0 && (
        <Card>
          <div className="flex items-center justify-between border-b border-line px-4 py-3 text-sm">
            <span className="font-medium text-fg">{plural(documents.length, 'document')}</span>
            {processing > 0 && (
              <span className="inline-flex items-center gap-1.5 text-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                {processing} processing
              </span>
            )}
          </div>
          <ul className="divide-y divide-line">
            {documents.map((doc) => (
              <DocumentRow key={doc.id} doc={doc} onDeleted={removed} onUpdated={updated} />
            ))}
          </ul>
        </Card>
      )}
    </section>
  )
}

function UploadProgress({ name, progress }: { name: string; progress: number | null }) {
  if (progress === null) return <span className="text-subtle">Waiting…</span>
  return (
    <span className="flex shrink-0 items-center gap-3 text-muted">
      <span
        role="progressbar"
        aria-label={`Uploading ${name}`}
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-2 sm:w-40"
      >
        <span className="block h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress}%` }} />
      </span>
      {/* Everything is sent, but the server still has to check and store it. */}
      <span className="w-28 text-right tabular-nums">{progress < 100 ? `Uploading ${progress}%` : 'Saving…'}</span>
    </span>
  )
}

const STATUS: Record<DocumentStatus, { label: string; className: string; Icon: typeof Clock; spin?: boolean }> = {
  uploaded: { label: 'Queued', className: 'bg-surface-2 text-muted', Icon: Clock },
  processing: { label: 'Processing…', className: 'bg-warning-soft text-warning-text', Icon: Loader2, spin: true },
  ready: { label: 'Ready', className: 'bg-success-soft text-success-text', Icon: CheckCircle2 },
  failed: { label: 'Failed', className: 'bg-danger-soft text-danger-text', Icon: AlertTriangle },
}

// What disappears from the Timeline together with a document; '' if nothing.
function describeLoss(facts: Fact[]): string {
  if (facts.length === 0) return ''
  const entries = `This also deletes its ${plural(facts.length, 'Timeline entry', 'Timeline entries')}`
  const corrected = facts.filter((f) => f.original).length
  return corrected ? `${entries}, including ${plural(corrected, 'correction')} you made. Your corrections can't be brought back.` : `${entries}.`
}

function DocumentRow({
  doc,
  onDeleted,
  onUpdated,
}: {
  doc: DocumentInfo
  onDeleted: (id: number) => void
  onUpdated: (doc: DocumentInfo) => void
}) {
  const [confirming, setConfirming] = useState(false)
  const [checking, setChecking] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [timelineLoss, setTimelineLoss] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const status = STATUS[doc.status]

  // Deleting a document also deletes its Timeline entries, with the corrections
  // the user typed. Those can't be brought back, so say it before asking. We
  // look this up now because it may have changed since the page was opened.
  const askToDelete = async () => {
    setChecking(true)
    try {
      const { facts } = await api<Timeline>(`/workspaces/${doc.workspace_id}/timeline`)
      setTimelineLoss(describeLoss(facts.filter((f) => f.document_id === doc.id)))
    } catch {
      setTimelineLoss('Its Timeline entries, and any corrections you made to them, are deleted too.')
    }
    setChecking(false)
    setConfirming(true)
  }

  const remove = async () => {
    setBusy(true)
    setError(null)
    try {
      await api<void>(`/workspaces/${doc.workspace_id}/documents/${doc.id}`, { method: 'DELETE' })
      onDeleted(doc.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete.')
      setBusy(false)
    }
  }

  const retry = async () => {
    setRetrying(true)
    setError(null)
    try {
      onUpdated(await api<DocumentInfo>(`/workspaces/${doc.workspace_id}/documents/${doc.id}/retry`, { method: 'POST' }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start again.')
    }
    setRetrying(false)
  }

  const open = async () => {
    setError(null)
    try {
      await openDocument(doc.workspace_id, doc.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the document.')
    }
  }

  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-danger-soft text-danger-text" aria-hidden>
          <FileText className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="wrap-anywhere text-sm font-medium text-fg">
            {/* Opens the original PDF in a new tab, to read it in full. */}
            <button onClick={open} title="Open the PDF" aria-label={`Open ${doc.filename}`} className={`inline rounded text-left hover:text-primary-text hover:underline ${focusRing}`}>
              {/* File names have no spaces; <wbr> lets a long one wrap after "_" or "-". */}
              {doc.filename.split(/(?<=[_-])/).map((part, i) => (
                <Fragment key={i}>
                  {i > 0 && <wbr />}
                  {part}
                </Fragment>
              ))}
            </button>
          </p>
          <p className="text-xs text-subtle">
            {formatSize(doc.file_size)} ·{' '}
            {/* Phones are too narrow for the time of day. */}
            <span className="sm:hidden">{formatDate(doc.created_at)}</span>
            <span className="hidden sm:inline">{formatDateTime(doc.created_at)}</span>
          </p>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${status.className}`}>
          <status.Icon className={`h-3.5 w-3.5 ${status.spin ? 'animate-spin' : ''}`} aria-hidden />
          {status.label}
        </span>
        {!confirming && (
          <button
            onClick={askToDelete}
            disabled={checking}
            aria-label={`Delete ${doc.filename}`}
            title="Delete"
            className={`rounded-lg p-2 text-subtle hover:bg-danger-soft hover:text-danger-text ${focusRing}`}
          >
            {checking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
          </button>
        )}
      </div>

      {confirming && (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-text">
          <div className="mr-auto">
            <p>Delete this document? Answers will no longer use it.</p>
            {timelineLoss && <p className="font-medium">{timelineLoss}</p>}
          </div>
          <Button variant="danger" size="sm" loading={busy} onClick={remove}>
            Confirm delete
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </div>
      )}
      {doc.status === 'failed' && (
        <div className="ml-12 mt-1 text-xs text-danger-text">
          <p>{doc.failure?.reason ?? 'This file could not be read.'}</p>
          {/* No button where it can't help, e.g. for a file with a password. */}
          {(doc.failure?.can_retry ?? true) && (
            <Button variant="secondary" size="sm" className="mt-2" loading={retrying} onClick={retry}>
              {!retrying && <RotateCw className="h-3.5 w-3.5" aria-hidden />}
              Try again
            </Button>
          )}
        </div>
      )}
      {error && <p role="alert" className="ml-12 mt-1 text-xs text-danger-text">{error}</p>}
    </li>
  )
}
