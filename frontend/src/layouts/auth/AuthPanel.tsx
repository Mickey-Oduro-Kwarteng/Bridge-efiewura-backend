import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

type Props = {
  /** "Step 1 of 2 · Master password": bars on top and a small label. */
  step?: { current: number; total: number; label: string }
  /** Above the title (a ScanBadge, a BigIcon…). */
  media?: ReactNode
  /** The page's <h1>. Leave out only when the content brings its own <h1>. */
  title?: ReactNode
  lead?: ReactNode
  /** 680px instead of 560px (recovery choices, longer forms). */
  wide?: boolean
  centered?: boolean
  /** Links under the card's content ("Can't sign in? · Create your vault"). */
  footer?: ReactNode
  children?: ReactNode
}

/** The card on sign-in pages. Its title is the page's <h1>. */
export function AuthPanel({ step, media, title, lead, wide, centered, footer, children }: Props) {
  return (
    <section
      className={cn(
        'md:rounded-panel md:border-edge md:shadow-panel w-full px-[22px] md:border md:bg-white md:px-10 md:py-8',
        wide ? 'md:w-[min(680px,calc(100vw-48px))]' : 'md:w-[min(560px,calc(100vw-48px))]',
        centered && 'text-center',
      )}
    >
      {step && (
        <>
          <div className="mb-3.5 flex gap-1.5 md:mb-[18px]" aria-hidden="true">
            {Array.from({ length: step.total }, (_, i) => (
              <i
                key={i}
                className={cn(
                  'h-1 flex-1 rounded-full',
                  i < step.current ? 'bg-brand' : 'bg-track',
                )}
              />
            ))}
          </div>
          <p className="text-muted mb-2.5 text-left text-xs font-semibold tracking-[0.08em] uppercase">
            Step {step.current} of {step.total} · {step.label}
          </p>
        </>
      )}
      {media}
      {title && (
        <h1
          className={cn(
            'font-display mb-1.5 text-[26px] leading-[1.12] font-extrabold tracking-[-0.8px] md:text-[28px]',
            media ? 'mt-[18px]' : undefined,
          )}
        >
          {title}
        </h1>
      )}
      {lead && (
        <p className="text-ink-2 mb-4 text-sm leading-normal md:mb-5 md:text-[14.5px]">{lead}</p>
      )}
      {children}
      {footer && (
        <div className="text-muted mt-[18px] flex flex-wrap items-center justify-center gap-2.5 text-sm">
          {footer}
        </div>
      )}
    </section>
  )
}
