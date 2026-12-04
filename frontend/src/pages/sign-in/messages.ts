/** Words for the sign-in page: why someone was signed out, and sign-in errors. */
import { isApiError } from '@/api/errors'
import { errorMessage } from '@/lib/error-message'
import type { SignedOutReason } from '@/session/session'

/** 'locked' = the server session is still open but the vault key is gone (reload or "Lock"). */
export type SignInReason = SignedOutReason | 'locked' | null

export function reasonText(reason: SignInReason, idleMinutes: number): string | null {
  switch (reason) {
    case 'locked':
      return 'Your vault is locked. Nothing was lost: enter your master password to open it again.'
    case 'idle':
      return `You were signed out after ${idleMinutes} minutes without activity. Nothing was lost; your vault is just locked.`
    case 'session-ended':
      return 'You were signed out, either from another device or because your session ended.'
    case 'password-changed':
      return 'Your master password was changed. Sign in with the new one.'
    case 'unfinished-sign-in':
      return 'Signing in wasn’t finished, so it was cancelled. Start again.'
    default:
      return null
  }
}

/** Like errorMessage, plus when a locked account opens again. */
export function signInError(e: unknown): string {
  if (isApiError(e, 'ACCOUNT_LOCKED') && e.retryAfter) {
    const time = e.retryAfter.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    return `Too many failed attempts. Sign-in opens again at ${time}.`
  }
  return errorMessage(e)
}

/**
 * The half-finished sign-in can't go on: it ran out (10 minutes), too many codes were sent, or
 * wrong codes locked the account (which ends the session). Start from the password again.
 */
export const mustRestart = (e: unknown) =>
  isApiError(e, 'NOT_SIGNED_IN') ||
  isApiError(e, 'SESSION_STAGE') ||
  isApiError(e, 'OTP_LIMIT') ||
  isApiError(e, 'ACCOUNT_LOCKED')

export function restartText(e: unknown): string {
  if (isApiError(e, 'NOT_SIGNED_IN') || isApiError(e, 'SESSION_STAGE'))
    return 'That took too long, so sign-in was cancelled. Start again.'
  return signInError(e)
}
