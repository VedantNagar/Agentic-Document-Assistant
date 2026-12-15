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
}

export interface Message {
  id: number
  chat_id: number
  role: 'user' | 'assistant'
  content: string
  sources: Source[] | null
  created_at: string
}

// What the backend sends while it writes an answer (send_message in chat.py).
export type AnswerEvent =
  | { type: 'text'; text: string } // the next piece of the answer
  | { type: 'restart' } // the model broke down; another one starts over
  | { type: 'done'; message: Message } // the saved answer
  | { type: 'stopped' } // stopped before any text; the question was removed
  | { type: 'error'; detail: string } // no answer; the question was removed

export interface TokenResponse {
  access_token: string
  token_type: string
}
