/**
 * /admin/recoveries: full-recovery requests. One admin approves after checking with the person;
 * nobody can approve their own. Rejecting asks for a reason, which is emailed to them.
 */
import { useCallback, useEffect, useState } from 'react'
import { Info } from 'lucide-react'
import { Link } from 'react-router'
import type { AdminRecovery, RecoveryRequestStatus } from '@/api/types'
import { RecoveryDecision } from '@/features/admin/RecoveryDecision'
import { listRecoveries } from '@/flows/admin'
import { PageHeader } from '@/layouts'
import { clockTime, relativeTime, shortDate } from '@/lib/time'
import { paths } from '@/router/paths'
import { Avatar, ErrorState, LoadingState, Tabs } from '@/ui'

const TABS: { value: RecoveryRequestStatus; label: string }[] = [
  { value: 'pending_approval', label: 'Waiting' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'completed', label: 'Completed' },
  { value: 'expired', label: 'Expired' },
]

const when = (iso: string) => `${shortDate(iso)}, ${clockTime(iso)}`

export default function RecoveriesPage() {
  const [status, setStatus] = useState<RecoveryRequestStatus>('pending_approval')
  const [rows, setRows] = useState<AdminRecovery[] | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    listRecoveries(status).then(
      (r) => (setRows(r), setFailed(false)),
      () => setFailed(true),
    )
  }, [status])
  useEffect(load, [load])

  const waiting = status === 'pending_approval'
  return (
    <>
      <PageHeader
        title="Recoveries"
        subtitle="Check with the person in person or by phone before you approve."
      />
      <div className="px-5 pb-3.5 md:px-8">
        <Tabs
          label="Show"
          value={status}
          onChange={(s) => (setStatus(s), setRows(null))}
          tabs={TABS}
        />
      </div>
      {failed && <ErrorState title="Couldn't load recoveries" onRetry={load} />}
      {!rows && !failed && <LoadingState />}
      {rows && !rows.length && (
        <p className="text-muted border-line border-t px-5 py-6 text-sm md:px-8">Nothing here.</p>
      )}
      {rows && rows.length > 0 && (
        <ul className="border-line border-y">
          {rows.map((r) => (
            <li
              key={r.id}
              className="border-line grid grid-cols-[38px_minmax(0,1fr)] items-center gap-x-3.5 gap-y-2.5 px-5 py-3.5 not-first:border-t md:grid-cols-[34px_minmax(0,1.4fr)_1fr_1fr_auto] md:px-8"
            >
              <Avatar name={r.name} className="size-[38px]! text-xs! md:size-[34px]!" />
              <div className="min-w-0">
                <Link
                  to={paths.adminUser(r.userId)}
                  className="block truncate font-semibold hover:underline"
                >
                  {r.name}
                </Link>
                <small className="text-muted block truncate text-[12.5px]">{r.email}</small>
              </div>
              <div className="text-ink-2 col-start-2 text-[13px] md:col-start-auto">
                Requested {when(r.createdAt)}
                {r.ip && (
                  <span className="text-muted block font-mono text-[11.5px]">{r.ip as string}</span>
                )}
              </div>
              <div className="text-ink-2 col-start-2 text-[13px] md:col-start-auto">
                {waiting
                  ? `Expires ${relativeTime(r.expiresAt)}`
                  : r.decidedAt
                    ? `Decided ${relativeTime(r.decidedAt as string)}`
                    : '—'}
                {r.reason && (
                  <span className="text-muted block text-[12.5px]">“{r.reason as string}”</span>
                )}
              </div>
              {waiting && (
                <RecoveryDecision
                  recovery={r}
                  onDecided={load}
                  className="col-span-2 flex gap-2 md:col-span-1"
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {waiting && (
        <p className="text-muted flex max-w-[760px] gap-2.5 px-5 pt-[18px] pb-8 text-[12.5px] leading-normal md:px-8">
          <Info aria-hidden="true" className="mt-0.5 size-[15px] flex-none" />
          Approving lets the person's new browser open their vault key, which a separate recovery
          service re-encrypts for that browser alone. You never see the key or their passwords.
        </p>
      )}
    </>
  )
}
