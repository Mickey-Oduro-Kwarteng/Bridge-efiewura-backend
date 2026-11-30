import type { ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/cn'

export type NoticeTone = 'info' | 'ok' | 'warn' | 'bad'

const TONES: Record<NoticeTone, { box: string; icon: string; Icon: typeof Info }> = {
  info: { box: 'bg-brand-soft', icon: 'text-brand', Icon: Info },
  ok: { box: 'bg-ok-soft', icon: 'text-ok', Icon: CircleCheck },
  warn: { box: 'bg-warn-soft', icon: 'text-warn', Icon: TriangleAlert },
  bad: { box: 'bg-bad-soft', icon: 'text-bad', Icon: CircleAlert },
}

type Props = {
  tone?: NoticeTone
  title?: ReactNode
  /** Replaces the tone's default icon. */
  icon?: ReactNode
  /** Buttons on the right (or underneath on a phone). */
  action?: ReactNode
  className?: string
  children?: ReactNode
}

/** A soft strip with an icon: explanations, warnings, "why you were signed out"… */
export function Notice({ tone = 'info', title, icon, action, className, children }: Props) {
  const t = TONES[tone]
  return (
    <div
      role={tone === 'bad' ? 'alert' : 'status'}
      className={cn(
        'rounded-control text-ink-2 flex flex-wrap items-start gap-x-3 gap-y-2.5 px-3.5 py-3 text-left text-[13.5px] leading-normal md:flex-nowrap',
        t.box,
        className,
      )}
    >
      <span className={cn('mt-px flex-none [&_svg]:size-[17px]', t.icon)} aria-hidden="true">
        {icon ?? <t.Icon />}
      </span>
      <div className="min-w-0 flex-1">
        {title && <b className="text-ink block text-sm font-semibold">{title}</b>}
        {children}
      </div>
      {action && (
        <div className="flex w-full gap-2 md:ml-auto md:w-auto md:self-center">{action}</div>
      )}
    </div>
  )
}
