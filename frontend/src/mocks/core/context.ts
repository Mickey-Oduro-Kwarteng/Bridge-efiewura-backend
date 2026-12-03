import type { SessionStage } from '@/api/types'
import type { MockDb, MSession, MUser } from '../db'

/** What a mock endpoint gets: the database, the request, and the signed-in session. */
export type Ctx = {
  db: MockDb
  body: Record<string, unknown>
  params: Record<string, string>
  query: URLSearchParams
  origin: string
  userAgent: string
  /** Set when the route requires a session. */
  session: MSession
  user: MUser
  /** Sets the "cookie" to a new session (or clears it). */
  setCookie(token: string | null): void
}

export type RouteOptions = {
  /** Session stages allowed. Omit for public routes. */
  session?: SessionStage[]
  admin?: boolean
  stepUp?: boolean
  status?: number
}

export type Handler = (ctx: Ctx) => unknown | Promise<unknown>
