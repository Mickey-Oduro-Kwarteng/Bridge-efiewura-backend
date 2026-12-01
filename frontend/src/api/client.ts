/**
 * The one place that talks HTTP to the backend (or to the mock, which answers the same URLs).
 *
 * - The session is an HttpOnly cookie: we never read it, we just send `credentials: 'include'`.
 * - Every changing request needs `x-csrf-token`. Any response that carries `csrfToken`
 *   (sign-in steps, sign-up, GET /auth/session) updates it here automatically.
 * - Errors become `ApiError` with a stable `code`.
 */
import { env } from '@/config/env'
import { ApiError } from './errors'

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
type Query = Record<string, string | number | boolean | undefined | null>

let csrfToken: string | null = null

export const csrf = {
  get: () => csrfToken,
  set: (token: string | null) => {
    csrfToken = token
  },
}

/** Called when the server says the session is gone (401 NOT_SIGNED_IN). */
type SessionLostListener = (error: ApiError) => void
const sessionLostListeners = new Set<SessionLostListener>()
export function onSessionLost(listener: SessionLostListener): () => void {
  sessionLostListeners.add(listener)
  return () => sessionLostListeners.delete(listener)
}

/** Base URL; tests point this at a full origin since Node's fetch needs absolute URLs. */
let baseUrl = env.apiBase
export function setApiBaseUrl(url: string) {
  baseUrl = url
}

function buildUrl(path: string, query?: Query): string {
  let url = baseUrl + path
  if (query) {
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') params.set(k, String(v))
    }
    const qs = params.toString()
    if (qs) url += `?${qs}`
  }
  return url
}

export async function request<T>(
  method: Method,
  path: string,
  options: { body?: unknown; query?: Query; signal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' }
  if (options.body !== undefined) headers['content-type'] = 'application/json'
  if (method !== 'GET' && csrfToken) headers['x-csrf-token'] = csrfToken

  let res: Response
  try {
    res = await fetch(buildUrl(path, options.query), {
      method,
      headers,
      credentials: 'include',
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    })
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw ApiError.network(cause)
  }

  const data: unknown =
    res.status === 204 ? undefined : await res.json().catch(() => (res.ok ? undefined : {}))

  if (data && typeof data === 'object' && 'csrfToken' in data) {
    const token = (data as { csrfToken?: unknown }).csrfToken
    if (typeof token === 'string') csrfToken = token
  }

  if (!res.ok) {
    // Real API errors are always JSON. Anything else came from in front of it (the dev proxy with
    // the backend down, a gateway, a static server): say it can't be reached, not "something went wrong".
    if (
      !res.headers.get('content-type')?.includes('json') &&
      (res.status === 404 || res.status >= 500)
    ) {
      throw ApiError.network(new Error(`HTTP ${res.status} without an API response`))
    }
    const error = ApiError.from(res.status, data)
    if (error.code === 'NOT_SIGNED_IN') {
      csrfToken = null
      sessionLostListeners.forEach((l) => l(error))
    }
    throw error
  }
  return data as T
}

export const http = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) =>
    request<T>('GET', path, { query, signal }),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, { body }),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, { body }),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, { body }),
  delete: <T>(path: string) => request<T>('DELETE', path),
}
