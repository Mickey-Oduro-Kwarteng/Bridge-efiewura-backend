import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/ui'

type Props = {
  page: number
  pageSize: number
  total: number
  onPage(page: number): void
  /** "Newer / Older" for the audit log, "Previous / Next" otherwise. */
  labels?: [string, string]
}

/** "Showing 21–40 of 312" with back/forward buttons. Hidden when everything fits on one page. */
export function Pager({ page, pageSize, total, onPage, labels = ['Previous', 'Next'] }: Props) {
  if (total <= pageSize && page === 1) return null
  const from = total ? (page - 1) * pageSize + 1 : 0
  const to = Math.min(total, page * pageSize)
  return (
    <nav
      aria-label="Pages"
      className="text-muted flex items-center justify-between px-5 pt-3.5 pb-7 text-[13px] md:px-8"
    >
      <span>
        Showing {from}–{to} of {total}
      </span>
      <div className="flex gap-2.5">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft />
          {labels[0]}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={to >= total}
          onClick={() => onPage(page + 1)}
        >
          {labels[1]}
          <ChevronRight />
        </Button>
      </div>
    </nav>
  )
}
