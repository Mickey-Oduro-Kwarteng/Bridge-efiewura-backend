import type { ReactNode } from 'react'

/** A titled block in the dev gallery: name and note on the left, examples on the right. */
export function Section({
  title,
  note,
  children,
}: {
  title: string
  note?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="border-line grid gap-4 border-t py-7 first:border-t-0 first:pt-2 md:grid-cols-[230px_1fr] md:gap-12">
      <div>
        <h2 className="mb-1.5 text-base font-bold tracking-[-0.1px]">{title}</h2>
        {note && <p className="text-muted text-[13.5px] leading-normal">{note}</p>}
      </div>
      <div className="grid min-w-0 gap-5">{children}</div>
    </section>
  )
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>
}
