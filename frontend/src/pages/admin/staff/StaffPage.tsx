/**
 * /admin/users: Staff & access. A recovery waiting for approval is a band across the top; then
 * search, status tabs and everyone. Admins never see vault data: there is none to show.
 */
import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import type { AdminUser, AdminUserStatus } from '@/api/types'
import { usePendingRecoveries } from '@/features/admin/pending-recoveries'
import { listStaff } from '@/flows/admin'
import { PageHeader } from '@/layouts'
import { ErrorState, InputBox, LoadingState, Tabs } from '@/ui'
import { Pager } from '../Pager'
import { RecoveryBand } from './RecoveryBand'
import { StaffTable } from './StaffTable'

const PAGE_SIZE = 20
type Filter = 'all' | AdminUserStatus
type Counts = { all: number; locked: number; disabled: number }

export default function StaffPage() {
  const pending = usePendingRecoveries()
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('') // q, after the person stops typing
  const [filter, setFilter] = useState<Filter>('all')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<{ items: AdminUser[]; total: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const [reload, setReload] = useState(0)
  const [counts, setCounts] = useState<Counts | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300)
    return () => clearTimeout(t)
  }, [q])

  useEffect(() => {
    let live = true
    listStaff({
      q: query || undefined,
      status: filter === 'all' ? undefined : filter,
      page,
      pageSize: PAGE_SIZE,
    }).then(
      (r) => live && (setResult(r), setFailed(false)),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [query, filter, page, reload])

  useEffect(() => {
    const total = (status?: AdminUserStatus) =>
      listStaff({ status, pageSize: 1 }).then((r) => r.total)
    Promise.all([total(), total('locked'), total('disabled')]).then(
      ([all, locked, disabled]) => setCounts({ all, locked, disabled }),
      () => undefined,
    )
  }, [])

  const pendingIds = useMemo(() => new Set((pending ?? []).map((r) => r.userId)), [pending])
  const stat = (n: number, label: string, color?: string) => (
    <div className="border-line px-6 not-first:border-l first:pl-0">
      <b
        className="font-display block text-[26px] leading-none font-extrabold tracking-[-0.6px]"
        style={{ color }}
      >
        {n}
      </b>
      <span className="text-muted text-[12.5px]">{label}</span>
    </div>
  )

  return (
    <>
      <PageHeader
        title="Staff & access"
        actions={
          counts && (
            <div className="flex max-md:hidden">
              {stat(counts.all, 'staff')}
              {stat(counts.locked, 'locked', 'var(--color-warn)')}
              {stat(counts.disabled, 'disabled', 'var(--color-bad)')}
            </div>
          )
        }
      />
      {pending?.[0] && <RecoveryBand recovery={pending[0]} more={pending.length - 1} />}
      <div className="flex flex-wrap items-center gap-3 px-5 pb-3.5 md:px-8">
        <InputBox icon={<Search />} size="sm" className="h-10! w-full md:w-[280px]">
          <input
            type="search"
            aria-label="Find a person"
            placeholder="Find a person"
            value={q}
            onChange={(e) => (setQ(e.target.value), setPage(1))}
          />
        </InputBox>
        <Tabs
          label="Show"
          value={filter}
          onChange={(f) => (setFilter(f), setPage(1))}
          tabs={[
            { value: 'all', label: 'Everyone' },
            { value: 'active', label: 'Active' },
            { value: 'locked', label: 'Locked' },
            { value: 'disabled', label: 'Disabled' },
          ]}
        />
      </div>
      {failed && <ErrorState title="Couldn't load staff" onRetry={() => setReload((n) => n + 1)} />}
      {!result && !failed && <LoadingState />}
      {result && (
        <>
          <StaffTable rows={result.items} pendingIds={pendingIds} />
          {!result.items.length && (
            <p className="text-muted px-5 py-6 text-sm md:px-8">Nobody matches.</p>
          )}
          <Pager page={page} pageSize={PAGE_SIZE} total={result.total} onPage={setPage} />
        </>
      )}
    </>
  )
}
