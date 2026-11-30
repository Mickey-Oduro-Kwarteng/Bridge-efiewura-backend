import { ScanFace } from 'lucide-react'
import { cn } from '@/lib/cn'

type Props = { active?: boolean; className?: string }

/** The pulsing Face ID badge (sign-in step 2, "Confirm it's you", the mock Face ID sheet). */
export function ScanBadge({ active = true, className }: Props) {
  const ring = 'absolute inset-0 rounded-[36px] border-2 border-brand opacity-0'
  return (
    <div
      aria-hidden="true"
      className={cn('relative mx-auto grid size-[116px] place-items-center', className)}
    >
      {active && (
        <>
          <span className={cn(ring, 'animate-scan')} />
          <span className={cn(ring, 'animate-scan [animation-delay:1.2s]')} />
        </>
      )}
      <span className="bg-brand shadow-btn grid size-[82px] place-items-center rounded-[26px] text-white">
        <ScanFace className="size-10" strokeWidth={1.75} />
      </span>
    </div>
  )
}
