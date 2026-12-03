/**
 * Time left before the idle sign-out (session/idle.ts does the signing out; this only shows it).
 * Ticks once a second while mounted.
 */
import { useEffect, useState } from 'react'
import { formatClock } from '@/lib/time'
import { getLastActivity } from '@/session/idle'
import { useSession } from '@/session/hooks'

export type AutoLock = {
  minutes: number
  remainingMs: number
  /** 1 = just active, 0 = about to lock. */
  fraction: number
  /** "8:12" */
  label: string
}

export function useAutoLock(): AutoLock {
  const { config } = useSession()
  const minutes = config?.idleTimeoutMinutes ?? 10
  const limitMs = minutes * 60_000
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const remainingMs = Math.max(0, Math.min(limitMs, limitMs - (now - getLastActivity())))
  return { minutes, remainingMs, fraction: remainingMs / limitMs, label: formatClock(remainingMs) }
}
