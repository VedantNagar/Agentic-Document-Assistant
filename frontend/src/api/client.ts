// One place for every call to the backend, so the base URL, the login token
// and error handling are written once instead of in every page.

// Empty in development (the Vite proxy forwards /api). In production the
// frontend and backend live on different domains, so the build sets this
// to the backend's URL, e.g. VITE_API_URL=https://api.example.com
const BASE_URL = import.meta.env.VITE_API_URL ?? ''

const TOKEN_KEY = 'token'

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

// Fired when the backend rejects our token (expired or invalid). The auth
// context listens for it and sends the user to the login page, so no page
// has to handle expiry itself.
export const UNAUTHORIZED_EVENT = 'auth:unauthorized'

// Carries the HTTP status so pages can react differently, e.g. 409 → "email taken".
export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// FastAPI returns "detail" as a string for errors we raise ourselves, and as a
// list of {loc, msg} objects for validation errors (422), e.g. a bad email.
function readableDetail(detail: unknown): string | null {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as { loc?: unknown[]; msg?: string }
    const field = first.loc?.[first.loc.length - 1]
    const msg = (first.msg ?? '').replace(/^Value error, /, '')
    return field ? `${field}: ${msg}` : msg
  }
  return null
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  const token = tokenStore.get()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  // FormData (file uploads) must set its own multipart Content-Type with a boundary.
  if (options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(`${BASE_URL}/api${path}`, { ...options, headers })

  if (!response.ok) {
    if (response.status === 401 && token) {
      tokenStore.clear()
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    }

    let message = `Request failed (${response.status})`
    try {
      message = readableDetail((await response.json()).detail) ?? message
    } catch {
      // Body was not JSON; keep the generic message.
    }
    throw new ApiError(response.status, message)
  }

  // 204 No Content (e.g. delete) has no body to parse.
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}
