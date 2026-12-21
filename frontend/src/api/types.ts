// TypeScript mirrors of the backend's Pydantic schemas (app/database/schemas).
// If a backend field is renamed, updating it here makes the compiler point at
// every page that uses it.

export interface User {
  id: number
  name: string
  email: string
  // A small image as a data: URL, or null for the initials avatar.
  profile_image: string | null
  created_at: string
}

export interface Workspace {
  id: number
  name: string
  description: string | null
  created_at: string // ISO date string; JSON has no date type
  // Filled in by GET /workspaces and GET /workspaces/{id}; 0 after create/rename.
  document_count: number
  chat_count: number
}

// Set by the backend's background processor (app/core/documents/processor.py).
export type DocumentStatus = 'uploaded' | 'processing' | 'ready' | 'failed'

export interface DocumentInfo {
  id: number
  workspace_id: number
  filename: string
  mime_type: string
  file_size: number // bytes
  status: DocumentStatus
  // Why it failed, and whether reading the same file again may help. Null
  // unless it failed, or if it failed before reasons were saved.
  failure: { reason: string; can_retry: boolean } | null
  created_at: string
}

export interface Chat {
  id: number
  workspace_id: number
  title: string
  created_at: string
}

export interface Source {
  document_id: number
  page_number: number
  chunk_index: number
  // Missing on answers saved before the backend started storing them.
  filename?: string | null
  excerpt?: string | null
  // Facts on this page that the user had corrected when this was answered.
  corrections?: { quote: string; text: string }[] | null
}

export interface Message {
  id: number
  chat_id: number
  role: 'user' | 'assistant'
  content: string
  sources: Source[] | null
  created_at: string
}

// How far a document has been read for the timeline (app/core/timeline).
export interface TimelineDocument {
  document_id: number
  filename: string
  // "none": not asked for yet; "unavailable": the document itself isn't ready
  status: 'none' | 'unavailable' | 'queued' | 'reading' | 'paused' | 'ready'
  done_parts: number
  total_parts: number | null
  note: string | null
}

export interface Fact {
  id: number
  document_id: number
  filename: string
  page_number: number
  date: string | null // "2021-03-19", "2021-03" or "2021"
  text: string
  quote: string
  original: { text: string; date: string | null } | null // the AI's version, if the user corrected it
}

export interface Timeline {
  uses_cloud: boolean
  documents: TimelineDocument[]
  facts: Fact[] // oldest first; those without a date at the end
}

// What the backend sends while it writes an answer (send_message in chat.py).
export type AnswerEvent =
  | { type: 'text'; text: string } // the next piece of the answer
  | { type: 'step'; text: string } // it is looking somewhere else first, e.g. in the Timeline
  | { type: 'restart' } // the model broke down; another one starts over
  | { type: 'done'; message: Message } // the saved answer
  | { type: 'stopped' } // stopped before any text; the question was removed
  | { type: 'error'; detail: string } // no answer; the question was removed

export interface TokenResponse {
  access_token: string
  token_type: string
}
