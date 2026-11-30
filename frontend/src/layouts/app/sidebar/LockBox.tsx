import { useAutoLock } from '@/features/auto-lock/useAutoLock'
import { CountdownRing } from '@/ui'
import { FADE } from './fade'

/** "Auto-lock in 8:12": time left before the idle sign-out. */
export function LockBox() {
  const { minutes, fraction, label } = useAutoLock()
  return (
    <div
      title={`Locks after ${minutes} minutes without activity`}
      className="rounded-tile ease-slow mt-auto flex w-full items-center gap-3 overflow-hidden bg-white/8 py-[9px] pr-2.5 pl-[11px] text-[12.5px] whitespace-nowrap text-white/75 transition-[width] duration-750 group-data-[collapsed=true]/side:w-[52px]"
    >
      <CountdownRing
        fraction={fraction}
        color="var(--color-signal)"
        track="rgb(255 255 255 / 0.25)"
        className="flex-none"
      />
      <div className={FADE}>
        {/* Read out only on focus/hover via title; a live countdown would be noisy. */}
        <b className="block text-[13px] font-semibold text-white tabular-nums">
          Auto-lock in {label}
        </b>
        after {minutes} min idle
      </div>
    </div>
  )
}
