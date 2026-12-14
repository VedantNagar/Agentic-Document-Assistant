import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { api } from '../api/client'
import type { DocumentInfo, DocumentStatus } from '../api/types'

// Same limit as the backend's MAX_DOCUMENT_SIZE_MB. Checked here only so the
// user hears about a too-big file instantly instead of after a long upload.
const MAX_SIZE_MB = 50
const POLL_MS = 2000

const isPending = (s: DocumentStatus) => s === 'uploaded' || s === 'processing'

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// Check a file before sending it; returns the reason it can't be uploaded.
function rejectReason(file: File): string | null {
  if (!file.name.toLowerCase().endsWith('.pdf')) return 'Only PDF files can be uploaded.'
  if (file.size > MAX_SIZE_MB * 1024 * 1024) return `Larger than the ${MAX_SIZE_MB} MB limit.`
  return null
}

interface UploadItem {
  key: string
  name: string
  error: string | null // null while uploading
}

export function DocumentsPanel({ workspaceId }: { workspaceId: number }) {
  const [documents, setDocuments] = useState<DocumentInfo[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [uploads, setUploads] = useState<UploadItem[]>([])
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const load = useCallback(
    () =>
      api<DocumentInfo[]>(`/workspaces/${workspaceId}/documents`)
        .then((docs) => {
          setDocuments(docs)
          setLoadError(null)
        })
        .catch((err) => setLoadError(err.message)),
    [workspaceId],
  )

  useEffect(() => {
    load()
  }, [load])

  // Processing runs in the background on the server, so the upload request
  // returns before the document is searchable. While any document is still
  // pending we re-fetch the list every 2 s; once all are ready or failed the
  // interval is cleared and no more requests are made.
  const anyPending = documents?.some((d) => isPending(d.status)) ?? false
  useEffect(() => {
    if (!anyPending) return
    const timer = setInterval(load, POLL_MS)
    return () => clearInterval(timer)
  }, [anyPending, load])

  const uploadFiles = async (files: File[]) => {
    // One at a time: a lawyer dropping 20 PDFs shouldn't start 20 parallel
    // uploads and OCR jobs on a small server.
    for (const file of files) {
      const key = `${file.name}-${file.size}-${Date.now()}`
      const reason = rejectReason(file)
      setUploads((u) => [...u, { key, name: file.name, error: reason }])
      if (reason) continue

      const form = new FormData()
      form.append('file', file)
      try {
        const doc = await api<DocumentInfo>(`/workspaces/${workspaceId}/documents`, { method: 'POST', body: form })
        setDocuments((list) => [doc, ...(list ?? [])])
        setUploads((u) => u.filter((x) => x.key !== key)) // now shown in the list itself
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Upload failed.'
        setUploads((u) => u.map((x) => (x.key === key ? { ...x, error: message } : x)))
      }
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault() // otherwise the browser opens the PDF itself
    setDragging(false)
    uploadFiles(Array.from(e.dataTransfer.files))
  }

  const removed = (id: number) => setDocuments((list) => list?.filter((d) => d.id !== id) ?? null)

  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold text-slate-900">Documents</h2>

      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`mt-3 rounded-xl border-2 border-dashed p-6 text-center text-sm ${
          dragging ? 'border-slate-900 bg-slate-100' : 'border-slate-300 bg-white'
        }`}
      >
        <p className="text-slate-600">Drag PDF files here, or</p>
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="mt-2 rounded-md bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700"
        >
          Choose files
        </button>
        <p className="mt-2 text-xs text-slate-400">PDF only, up to {MAX_SIZE_MB} MB each. Scanned PDFs are read with OCR.</p>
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
        <ul className="mt-3 space-y-1 text-sm">
          {uploads.map((u) => (
            <li key={u.key} className="flex items-center justify-between rounded-md bg-white px-3 py-2 shadow-sm">
              <span className="truncate text-slate-700">{u.name}</span>
              {u.error ? (
                <span className="flex items-center gap-3">
                  <span role="alert" className="text-red-700">{u.error}</span>
                  <button onClick={() => setUploads((x) => x.filter((y) => y.key !== u.key))} className="text-slate-500 underline">
                    Dismiss
                  </button>
                </span>
              ) : (
                <span className="text-slate-500">Uploading…</span>
              )}
            </li>
          ))}
        </ul>
      )}

      {loadError && <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}
      {documents === null && !loadError && <p className="mt-4 text-slate-500">Loading…</p>}
      {documents?.length === 0 && <p className="mt-4 text-sm text-slate-500">No documents yet. Upload a PDF to start asking questions about it.</p>}

      {documents && documents.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {documents.map((doc) => (
            <DocumentRow key={doc.id} doc={doc} onDeleted={removed} />
          ))}
        </ul>
      )}
    </section>
  )
}

const STATUS_STYLE: Record<DocumentStatus, { label: string; className: string }> = {
  uploaded: { label: 'Queued', className: 'bg-slate-100 text-slate-700' },
  processing: { label: 'Processing…', className: 'bg-amber-100 text-amber-800' },
  ready: { label: 'Ready', className: 'bg-green-100 text-green-800' },
  failed: { label: 'Failed', className: 'bg-red-100 text-red-800' },
}

function DocumentRow({ doc, onDeleted }: { doc: DocumentInfo; onDeleted: (id: number) => void }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const status = STATUS_STYLE[doc.status]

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

  return (
    <li className="px-4 py-3">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-900">{doc.filename}</p>
          <p className="text-xs text-slate-500">
            {formatSize(doc.file_size)} · uploaded {new Date(doc.created_at).toLocaleString()}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${status.className}`}>{status.label}</span>
          {confirming ? (
            <>
              <button
                onClick={remove}
                disabled={busy}
                className="rounded-md bg-red-600 px-3 py-1 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {busy ? 'Deleting…' : 'Confirm delete'}
              </button>
              <button onClick={() => setConfirming(false)} className="text-sm text-slate-600 underline">
                Cancel
              </button>
            </>
          ) : (
            <button onClick={() => setConfirming(true)} className="text-sm text-red-700 underline">
              Delete
            </button>
          )}
        </div>
      </div>
      {doc.status === 'failed' && (
        <p className="mt-1 text-xs text-red-700">This file could not be read. Delete it and try uploading it again.</p>
      )}
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </li>
  )
}
