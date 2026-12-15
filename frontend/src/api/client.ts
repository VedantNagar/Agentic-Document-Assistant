// One place for every call to the backend, so the base URL, the login token
// and error handling are written once instead of in every page.

// Empty in development (the Vite proxy forwards /api) and in Docker (nginx
// forwards /api). Only needed if the backend ever lives on another domain:
// then the build sets it, e.g. VITE_API_URL=https://api.example.com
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

// Messages for failures that never reach our backend's own error handling,
// worded for people who don't know what "fetch" or "502" means.
const OFFLINE_MESSAGE = "Can't reach the server. Check your internet connection and try again."
const SERVER_DOWN_MESSAGE = 'The server is not responding right now. Please try again in a minute.'

// Remembers, across the redirect, that the user was logged out because the
// session ended, so the login page can say why instead of silently appearing.
export const SESSION_EXPIRED_KEY = 'sessionExpired'

// Sends the request and turns any failure into an ApiError with a readable
// message. Shared by api() (JSON), apiBlob() (files) and
// apiEvents() (answers that arrive in pieces).
async function request(path: string, options: RequestInit): Promise<Response> {
  const headers = new Headers(options.headers)
  const token = tokenStore.get()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  // FormData (file uploads) must set its own multipart Content-Type with a boundary.
  if (options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }

  let response: Response
  try {
    response = await fetch(`${BASE_URL}/api${path}`, { ...options, headers })
  } catch {
    // fetch only throws when no answer arrived at all: offline, DNS, server down.
    throw new ApiError(0, OFFLINE_MESSAGE)
  }

  return checked(response, token)
}

// Returns a good response unchanged and turns a failed one into an ApiError.
async function checked(response: Response, token: string | null): Promise<Response> {
  if (!response.ok) {
    // Only if the rejected token is still the current one: when several requests
    // fail together, a late one must not log out someone who just logged in again.
    if (response.status === 401 && token && token === tokenStore.get()) {
      tokenStore.clear()
      sessionStorage.setItem(SESSION_EXPIRED_KEY, '1')
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    }

    let message: string | null = null
    try {
      message = readableDetail((await response.json()).detail)
    } catch {
      // Body was not JSON, e.g. nginx's own error page when the backend is down.
    }
    if (!message) {
      message = [502, 503, 504].includes(response.status) ? SERVER_DOWN_MESSAGE : `Request failed (${response.status})`
    }
    throw new ApiError(response.status, message)
  }
  return response
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await request(path, options)
  // 204 No Content (e.g. delete) has no body to parse.
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

// For files (the original PDFs). The token travels in a header, which a plain
// <a href> can't send, so the file is fetched here and handed to the browser.
export async function apiBlob(path: string): Promise<Blob> {
  return (await request(path, {})).blob()
}

// For answers that arrive in pieces. The backend sends Server-Sent Events:
// each is a line "data: {json}" followed by a blank line. The browser's own
// EventSource can't send a POST or our token, so the response is read by hand.
export async function* apiEvents<T>(path: string, options: RequestInit): AsyncGenerator<T> {
  const response = await request(path, options)
  if (!response.body) return
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>
    try {
      chunk = await reader.read()
    } catch {
      return // Connection lost. The caller sees that no final event arrived.
    }
    if (chunk.done) return
    // The network cuts the data anywhere, even inside a character such as "₹",
    // so keep the unfinished end in the buffer until the rest arrives.
    buffer += decoder.decode(chunk.value, { stream: true })
    const events = buffer.split('\n\n')
    buffer = events.pop() ?? ''
    for (const event of events) {
      if (event.startsWith('data:')) yield JSON.parse(event.slice('data:'.length)) as T
    }
  }
}

// For uploads. fetch can't report how much of a file has been sent, so this
// uses the browser's older XMLHttpRequest, which can. onProgress gets 0 to 100.
export async function apiUpload<T>(path: string, form: FormData, onProgress: (percent: number) => void): Promise<T> {
  const token = tokenStore.get()
  const response = await new Promise<Response>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${BASE_URL}/api${path}`)
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    // Wrapped in a Response, so errors are handled by the same code as everywhere else.
    xhr.onload = () => resolve(new Response(xhr.responseText, { status: xhr.status }))
    xhr.onerror = () => reject(new ApiError(0, OFFLINE_MESSAGE))
    xhr.send(form)
  })
  return (await checked(response, token)).json() as Promise<T>
}
