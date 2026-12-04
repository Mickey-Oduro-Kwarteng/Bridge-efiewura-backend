/**
 * A tiny server framework on top of MSW so each mock endpoint reads like the real controller:
 * guards (session stage, CSRF, admin, step-up) run in the same order as the backend's AuthGuard,
 * and errors have the same `{ statusCode, code, message, ...extra }` shape.
 */
import { delay, http, HttpResponse, type HttpResponseResolver } from 'msw'
import { loadDb, nowIso, saveDb, type MockDb, type MSession, type MUser } from '../db'
import { ensureSeeded } from '../seed'
import { API, MockError, STEP_UP_MINUTES } from './constants'
import type { Ctx, Handler, RouteOptions } from './context'
import { resolveSession } from './sessions'

let latency: [number, number] = [120, 350]
/** Tests set this to [0, 0]. */
export function setMockLatency(min: number, max: number) {
  latency = [min, max]
}

function guard(db: MockDb, method: string, headers: Headers, opts: RouteOptions) {
  if (!opts.session) return null
  const resolved = resolveSession(db)
  if (!resolved) throw new MockError(401, 'NOT_SIGNED_IN', 'Please sign in.')
  if (!opts.session.includes(resolved.session.stage)) {
    throw new MockError(401, 'SESSION_STAGE', 'This step is not available for your session.')
  }
  if (method !== 'GET' && headers.get('x-csrf-token') !== resolved.session.csrfToken) {
    throw new MockError(403, 'CSRF', 'Missing or invalid CSRF token.')
  }
  if (opts.admin && resolved.user.role !== 'admin')
    throw new MockError(403, 'FORBIDDEN', 'Admins only.')
  if (opts.stepUp) {
    const at = resolved.session.stepUpAt ? new Date(resolved.session.stepUpAt).getTime() : 0
    if (Date.now() - at > STEP_UP_MINUTES * 60_000) {
      throw new MockError(
        403,
        'STEP_UP_REQUIRED',
        'Confirm with the code we email you to continue.',
      )
    }
  }
  // Like SessionsService.touch: keep the session alive.
  resolved.session.lastSeenAt = nowIso()
  return resolved
}

/** One request at a time touches the database, so concurrent requests can't overwrite each other. */
let queue: Promise<unknown> = Promise.resolve()
function serialised<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn)
  queue = run.catch(() => undefined)
  return run
}

export function route(
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  path: string,
  handler: Handler,
  opts: RouteOptions = {},
) {
  const resolver: HttpResponseResolver = async ({ request, params }) => {
    await delay(latency[0] + Math.random() * (latency[1] - latency[0]))
    return serialised(() => handle(request, params as Record<string, string>, handler, opts))
  }
  return http[method](`${API}${path}`, resolver)
}

async function handle(
  request: Request,
  params: Record<string, string>,
  handler: Handler,
  opts: RouteOptions,
) {
  const db = await ensureSeeded(loadDb())
  const url = new URL(request.url)
  let body: Record<string, unknown> = {}
  if (request.method !== 'GET' && request.method !== 'DELETE') {
    const text = await request.text()
    if (text) {
      if (!request.headers.get('content-type')?.includes('application/json')) {
        return HttpResponse.json(
          {
            statusCode: 415,
            code: 'UNSUPPORTED_MEDIA_TYPE',
            message: 'Send requests as application/json.',
          },
          { status: 415 },
        )
      }
      body = JSON.parse(text)
    }
  }
  try {
    const resolved = guard(db, request.method, request.headers, opts)
    const ctx: Ctx = {
      db,
      body,
      params,
      query: url.searchParams,
      origin: url.origin,
      // The worker doesn't always pass the header on; the page's own user agent is the same browser.
      userAgent:
        request.headers.get('user-agent') ??
        (typeof navigator !== 'undefined' ? navigator.userAgent : 'Mock browser'),
      session: resolved?.session as MSession,
      user: resolved?.user as MUser,
      setCookie: (token) => {
        db.cookie = token
      },
    }
    const result = await handler(ctx)
    saveDb(db)
    const status = opts.status ?? 200
    if (status === 204 || result === undefined) return new HttpResponse(null, { status: 204 })
    return HttpResponse.json(result as never, { status })
  } catch (e) {
    // Failed requests still change state (lockout counters, audit), like the real server.
    saveDb(db)
    if (e instanceof MockError) {
      return HttpResponse.json(
        { statusCode: e.status, code: e.code, message: e.message, ...e.extra },
        { status: e.status },
      )
    }
    console.error('[mock api] handler crashed', e)
    return HttpResponse.json(
      { statusCode: 500, code: 'UNKNOWN', message: 'Mock server error.' },
      { status: 500 },
    )
  }
}
