import { useEffect, useState, useSyncExternalStore } from 'react'
import { CircleAlert } from 'lucide-react'
import { cn } from '@/lib/cn'
import { CountdownRing } from '../feedback/CountdownRing'
import { toastStore, type Toast } from './toast-store'

/** Seconds left on a countdown toast, ticking once a second. */
function useSecondsLeft(t: Toast | null) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!t?.countdown) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [t])
  if (!t?.countdown) return 0
  const elapsed = Math.max(0, Math.floor((now - t.shownAt) / 1000))
  return Math.max(0, t.countdown - elapsed)
}

/** Mounted once. Sits above the phone's bottom bar. */
export function Toaster() {
  const { current } = useSyncExternalStore(toastStore.subscribe, toastStore.get)
  // Keep the last toast on screen while it slides away.
  const [last, setLast] = useState<Toast | null>(current)
  if (current && current !== last) setLast(current)
  const t = current ?? last
  const left = useSecondsLeft(t)

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'pointer-events-none fixed bottom-[104px] left-1/2 z-50 -translate-x-1/2 md:bottom-7',
        'ease-soft transition-[translate,opacity] duration-450',
        current ? 'translate-y-0 opacity-100' : 'translate-y-[160%] opacity-0',
      )}
    >
      {t && (
        <div
          className={cn(
            'shadow-toast flex items-center gap-3 rounded-2xl py-2.5 pr-[18px] text-sm font-medium whitespace-nowrap text-white',
            t.countdown || t.tone === 'error' ? 'pl-2.5' : 'pl-[18px]',
            t.tone === 'error' ? 'bg-bad' : 'bg-ink',
          )}
        >
          {t.tone === 'error' && <CircleAlert aria-hidden="true" className="size-5 flex-none" />}
          {!!t.countdown && <CountdownRing fraction={left / t.countdown} />}
          <span>{t.message}</span>
          {!!t.countdown && (
            <span className="opacity-60">
              · clears in <b className="tabular-nums">{left}</b>s
            </span>
          )}
        </div>
      )}
    </div>
  )
}
