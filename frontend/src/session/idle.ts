/**
 * Idle sign-out and keep-alive.
 *
 * The server ends a full session after `idleTimeoutMinutes` with no requests. So:
 *  - no activity on the page for that long -> sign out here too (and tell the server);
 *  - activity on the page while no requests are made (reading, typing a long note) -> touch
 *    the session now and then, so the server doesn't end it under the person's feet.
 */
import { api } from '@/api/endpoints'
import { sessionStore, signOut } from './session'

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'focus'] as const
const KEEPALIVE_EVERY_MS = 2 * 60_000
const CHECK_EVERY_MS = 15_000

let lastActivity = Date.now()

/** When the person last touched the page (the auto-lock countdown reads this). */
export const getLastActivity = () => lastActivity

export function startIdleWatch(): () => void {
  if (typeof window === 'undefined') return () => undefined
  lastActivity = Date.now()
  let lastKeepalive = Date.now()

  const onActivity = () => {
    lastActivity = Date.now()
    const status = sessionStore.get().status
    if (
      (status === 'unlocked' || status === 'locked') &&
      Date.now() - lastKeepalive > KEEPALIVE_EVERY_MS
    ) {
      lastKeepalive = Date.now()
      api.auth.session().catch(() => undefined) // a 401 here signs out via onSessionLost
    }
  }

  const check = () => {
    const { status, config } = sessionStore.get()
    if (status !== 'unlocked') return
    const limitMs = (config?.idleTimeoutMinutes ?? 10) * 60_000
    if (Date.now() - lastActivity >= limitMs) void signOut('idle')
  }

  ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true }))
  // Timers are throttled in background tabs; also check as soon as the tab comes back.
  const onVisible = () => document.visibilityState === 'visible' && check()
  document.addEventListener('visibilitychange', onVisible)
  const timer = setInterval(check, CHECK_EVERY_MS)

  return () => {
    ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, onActivity))
    document.removeEventListener('visibilitychange', onVisible)
    clearInterval(timer)
  }
}
