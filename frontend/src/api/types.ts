// TypeScript mirrors of the backend's Pydantic schemas (app/database/schemas).
// If a backend field is renamed, updating it here makes the compiler point at
// every page that uses it.

export interface User {
  id: number
  name: string
  email: string
  profile_image: string | null
}

export interface TokenResponse {
  access_token: string
  token_type: string
}
