import type { ReactNode } from 'react'

type Props = { title: string; description?: ReactNode; children: ReactNode }

/**
 * A settings section as a row, not a card: title and explanation on the left, controls on the
 * right. On a phone the title becomes a small caps label above the controls.
 */
export function SettingsRow({ title, description, children }: Props) {
  return (
    <section className="border-line py-[22px] not-first:border-t first:pt-2 md:grid md:grid-cols-[250px_1fr] md:gap-12 md:py-[26px]">
      <div className="mb-2 md:mb-0">
        <h2 className="text-muted md:text-ink mb-1.5 text-xs font-bold tracking-[0.12em] uppercase md:text-base md:tracking-[-0.1px] md:normal-case">
          {title}
        </h2>
        {description && (
          <p className="text-muted text-[13px] leading-normal md:text-[13.5px]">{description}</p>
        )}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

/** A line in a settings list: icon tile, title + detail, and actions on the right. */
export function SettingsLine({
  icon,
  tone = 'brand',
  title,
  detail,
  children,
}: {
  icon: ReactNode
  tone?: 'brand' | 'bad'
  title: ReactNode
  detail?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="border-line flex items-center gap-3.5 py-[13px] not-first:border-t">
      <span
        aria-hidden="true"
        className={`grid size-[38px] flex-none place-items-center rounded-[11px] [&_svg]:size-[18px] ${tone === 'bad' ? 'bg-bad-soft text-bad' : 'bg-brand-soft text-brand'}`}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <b className="block truncate text-[14.5px] font-semibold">{title}</b>
        {detail && <small className="text-muted block truncate text-[13px]">{detail}</small>}
      </div>
      {children && <div className="flex flex-none items-center gap-1.5">{children}</div>}
    </div>
  )
}
