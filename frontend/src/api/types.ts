// TypeScript mirrors of the backend's Pydantic schemas (app/database/schemas).
// If a backend field is renamed, updating it here makes the compiler point at
// every page that uses it.

export interface User {
  id: number
  name: string
  email: string
  profile_image: string | null
}

export interface Workspace {
  id: number
  name: string
  description: string | null
  created_at: string // ISO date string; JSON has no date type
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

export interface TokenResponse {
  access_token: string
  token_type: string
}
