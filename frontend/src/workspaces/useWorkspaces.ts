import { createContext, useContext } from 'react'
import type { Workspace } from '../api/types'

export interface WorkspacesState {
  workspaces: Workspace[] | null // null = still loading
  error: string | null
  added: (ws: Workspace) => void
  updated: (ws: Workspace) => void
  removed: (id: number) => void
}

// The sidebar and the Workspaces page show the same list. Sharing one copy
// means a case created, renamed or deleted on the page changes in the
// sidebar at the same moment.
export const WorkspacesContext = createContext<WorkspacesState | null>(null)

export function useWorkspaces(): WorkspacesState {
  const ctx = useContext(WorkspacesContext)
  if (!ctx) throw new Error('useWorkspaces must be used inside <WorkspacesProvider>')
  return ctx
}
