import type { ReactNode } from 'react'

/** The side column on account sub-pages: short lines saying what will happen. */
export function SideInfo({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <aside className="border-line grid content-start gap-[22px] border-t px-5 pt-5 pb-8 md:border-t-0 md:border-l md:px-7 md:py-[26px]">
      {title && <p className="text-ink-2 -mb-2 text-[13px] font-semibold">{title}</p>}
      {children}
    </aside>
  )
}

export function InfoLine({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <p className="text-ink-2 [&_svg]:text-brand flex gap-3 text-[13.5px] leading-normal [&_svg]:mt-0.5 [&_svg]:size-[18px] [&_svg]:flex-none">
      {icon}
      <span>{children}</span>
    </p>
  )
}
