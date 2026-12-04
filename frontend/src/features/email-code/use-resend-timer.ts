/** Seconds until another code may be asked for, counting down once a second. */
import { useEffect, useState } from 'react'

export function useResendTimer(sentAt: number, waitSeconds: number): number {
  const [now, setNow] = useState(() => Date.now())
  const left = Math.max(0, Math.ceil((sentAt + waitSeconds * 1000 - now) / 1000))

  useEffect(() => {
    if (left <= 0) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [left, sentAt])

  return left
}
