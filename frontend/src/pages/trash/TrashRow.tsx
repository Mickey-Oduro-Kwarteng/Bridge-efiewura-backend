/** One deleted password: who it was, how long until it's gone for good, Restore / Delete for good. */
import { RotateCcw, Trash2 } from 'lucide-react'
import { SiteLogo } from '@/brand'
import { daysUntil, relativeTime } from '@/lib/time'
import type { TrashedItem } from '@/vault/vault'
import { Button } from '@/ui'

const KEEP_DAYS = 30

type Props = { item: TrashedItem; busy: boolean; onRestore(): void; onDelete(): void }

export function TrashRow({ item, busy, onRestore, onDelete }: Props) {
  const left = daysUntil(item.purgeAfter)
  const site = item.data?.site || 'Unreadable item'
  return (
    <li className="border-line grid grid-cols-[40px_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5 border-t px-5 py-3.5 md:grid-cols-[40px_minmax(0,1fr)_220px_auto] md:px-8">
      <SiteLogo url={item.data?.url} title={site} />
      <div className="min-w-0">
        <b className="block truncate text-[14.5px] font-semibold">{site}</b>
        <small className="text-muted block truncate text-[13px]">
          {item.data?.username ? `${item.data.username} · ` : ''}deleted{' '}
          {relativeTime(item.deletedAt)}
        </small>
      </div>
      <div className="text-muted col-start-2 text-[12.5px] md:col-start-auto">
        Deleted for good in <b className="text-ink-2">{left === 1 ? '1 day' : `${left} days`}</b>
        <div className="bg-track mt-1.5 h-[5px] overflow-hidden rounded-full" aria-hidden="true">
          <i
            className="block h-full rounded-full"
            style={{
              width: `${Math.min(100, ((KEEP_DAYS - left) / KEEP_DAYS) * 100)}%`,
              background: left <= 5 ? 'var(--color-bad)' : 'var(--color-warn)',
            }}
          />
        </div>
      </div>
      <div className="col-span-2 flex gap-2 md:col-span-1">
        <Button
          variant="secondary"
          size="sm"
          className="flex-1 md:flex-none"
          disabled={busy}
          onClick={onRestore}
        >
          <RotateCcw />
          Restore
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-bad! flex-1 md:flex-none"
          disabled={busy}
          onClick={onDelete}
        >
          <Trash2 />
          Delete for good
        </Button>
      </div>
    </li>
  )
}
