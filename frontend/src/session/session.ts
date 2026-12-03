/**
 * Who is signed in, and whether the vault is open.
 *
 *   loading     checking the session on page load
 *   signed-out  no session
 *   enrolling   signed up / recovered; setting up Face ID on this device (vault key in memory)
 *   locked      the server session is valid but the vault key is gone (page reload, or locked):
 *               the person signs in again to open it
 *   unlocked    signed in with the vault key in memory
 *
 * The vault key is kept in this module only: never in React state, storage or the URL.
 */
import { csrf, onSessionLost } from '@/api/client'
import { api } from '@/api/endpoints'
import { isApiError } from '@/api/errors'
import type { PublicConfig, UserBrief } from '@/api/types'
import { wipe } from '@/crypto/encoding'
import type { VaultKey } from '@/crypto/gatehouse'
import { createStore } from '@/lib/store'

export type SessionStatus = 'loading' | 'signed-out' | 'enrolling' | 'locked' | 'unlocked'

/** Why the person ended up signed out; the sign-in page can explain it. */
export type SignedOutReason =
  | 'signed-out' // they pressed sign out
  | 'idle' // inactive for idleTimeoutMinutes
  | 'session-ended' // the server ended it (expired, signed out elsewhere, disabled by an admin)
  | 'password-changed' // after a recovery: sign in with the new password
  | 'unfinished-setup' // reloaded in the middle of sign-up / recovery

export type SessionState = {
  status: SessionStatus
  user: UserBrief | null
  config: PublicConfig | null
  signedOutReason: SignedOutReason | null
  /**
   * Who was signed in before an idle or remote sign-out, so sign-in can say "Welcome back, Ama".
   * Memory only: gone after a reload.
   */
  lastUser: UserBrief | null
  /** When the vault was last opened (ms), for "signed in 9:41". */
  unlockedAt: number | null
}

export const sessionStore = createStore<SessionState>({
  status: 'loading',
  user: null,
  config: null,
  signedOutReason: null,
  lastUser: null,
  unlockedAt: null,
})

let vaultKey: VaultKey | null = null

/** The open vault key, or null when locked/signed out. */
export const getVaultKey = () => vaultKey

export function requireVaultKey(): VaultKey {
  if (!vaultKey) throw new Error('The vault is locked.')
  return vaultKey
}

function dropKey() {
  wipe(vaultKey)
  vaultKey = null
}

/** Replaces the key; the old one is wiped unless it's the same buffer (sign-up hands the same key on). */
function setKey(key: VaultKey) {
  if (vaultKey !== key) wipe(vaultKey)
  vaultKey = key
}

// ---------- other tabs ----------
const channel =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('gatehouse-session') : null
// Node (tests) would otherwise stay alive for the channel; browsers have no unref.
;(channel as unknown as { unref?: () => void } | null)?.unref?.()
channel?.addEventListener(
  'message',
  (e: MessageEvent<{ type: 'signed-out'; reason: SignedOutReason }>) => {
    if (e.data?.type === 'signed-out' && sessionStore.get().status !== 'signed-out') {
      markSignedOut(e.data.reason, { broadcast: false })
    }
  },
)

// ---------- transitions ----------

export async function loadConfig(): Promise<PublicConfig> {
  const existing = sessionStore.get().config
  if (existing) return existing
  const config = await api.system.config()
  sessionStore.set({ config })
  return config
}

/** On page load: where are we? */
export async function bootstrap() {
  try {
    await loadConfig()
  } catch {
    /* shown by the page that needs it */
  }
  try {
    const s = await api.auth.session()
    if (s.stage === 'full') {
      // The vault key was only in memory: it's gone after a reload.
      dropKey()
      sessionStore.set({ status: 'locked', user: s.user, signedOutReason: null })
      return
    }
    // A half-finished sign-in or set-up can't continue without what was in memory.
    await api.auth.logout().catch(() => undefined)
    markSignedOut(s.stage === 'enrol' ? 'unfinished-setup' : null, { broadcast: false })
  } catch (e) {
    if (!isApiError(e, 'NOT_SIGNED_IN')) console.warn('[session] could not check the session', e)
    markSignedOut(null, { broadcast: false })
  }
}

export function markUnlocked(user: UserBrief, key: VaultKey) {
  setKey(key)
  sessionStore.set({ status: 'unlocked', user, signedOutReason: null, unlockedAt: Date.now() })
}

/** Between an enrol session and a registered passkey (sign-up, device or full recovery). */
export function markEnrolling(user: UserBrief | null, key: VaultKey) {
  setKey(key)
  sessionStore.set({ status: 'enrolling', user, signedOutReason: null })
}

/** Closes the vault but keeps the server session (e.g. a "lock now" button). */
export function lock() {
  if (sessionStore.get().status !== 'unlocked') return
  dropKey()
  sessionStore.set({ status: 'locked' })
}

/** Reasons where the same person will most likely sign straight back in. */
const WELCOME_BACK: (SignedOutReason | null)[] = ['idle', 'session-ended', 'password-changed']

export function markSignedOut(reason: SignedOutReason | null, opts: { broadcast?: boolean } = {}) {
  dropKey()
  csrf.set(null)
  const { user, lastUser } = sessionStore.get()
  sessionStore.set({
    status: 'signed-out',
    user: null,
    signedOutReason: reason,
    lastUser: WELCOME_BACK.includes(reason) ? (user ?? lastUser) : null,
  })
  if (opts.broadcast !== false && reason) channel?.postMessage({ type: 'signed-out', reason })
}

/** "Not you?" on the sign-in page. */
export function forgetLastUser() {
  sessionStore.set({ lastUser: null, signedOutReason: null })
}

export async function signOut(reason: SignedOutReason = 'signed-out') {
  try {
    await api.auth.logout()
  } catch {
    /* already gone on the server: fine */
  }
  markSignedOut(reason)
}

export async function signOutEverywhere(): Promise<number> {
  const { ended } = await api.auth.logoutAll()
  markSignedOut('signed-out')
  return ended
}

// The server says the session is gone (expired, ended elsewhere, account disabled).
onSessionLost(() => {
  if (sessionStore.get().status !== 'signed-out')
    markSignedOut('session-ended', { broadcast: false })
})
