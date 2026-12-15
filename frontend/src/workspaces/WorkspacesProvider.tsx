import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { api } from '../api/client'
import type { Workspace } from '../api/types'
import { WorkspacesContext } from './useWorkspaces'

export function WorkspacesProvider({ children }: { children: ReactNode }) {
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { pathname } = useLocation()

  // Bumped on every local change, so a list requested before the change but
  // answered after it can't undo it (same approach as DocumentsPanel).
  const changes = useRef(0)

  // Refreshed in the background on each page change: uploading a document or
  // starting a chat changes the counts shown on the cards. The old list stays
  // visible meanwhile, so nothing flickers.
  useEffect(() => {
    let stale = false
    const fetchList = (): Promise<void> => {
      const sentAt = changes.current
      return api<Workspace[]>('/workspaces')
        .then((list) => {
          if (stale) return
          if (sentAt !== changes.current) return fetchList()
          setWorkspaces(list)
          setError(null)
        })
        .catch((err) => {
          if (!stale) setError(err.message)
        })
    }
    fetchList()
    return () => {
      stale = true
    }
  }, [pathname])

  const change = (update: (list: Workspace[]) => Workspace[]) => {
    changes.current++
    setWorkspaces((list) => update(list ?? []))
  }

  return (
    <WorkspacesContext.Provider
      value={{
        workspaces,
        error,
        added: (ws) => change((list) => [ws, ...list]),
        // Rename returns the workspace without counts; keep the ones we have.
        updated: (ws) =>
          change((list) => list.map((w) => (w.id === ws.id ? { ...ws, document_count: w.document_count, chat_count: w.chat_count } : w))),
        removed: (id) => change((list) => list.filter((w) => w.id !== id)),
      }}
    >
      {children}
    </WorkspacesContext.Provider>
  )
}
