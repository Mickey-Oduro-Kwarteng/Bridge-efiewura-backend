/**
 * /admin/audit: every sign-in, failure, change and admin action, newest first. The list of event
 * names is written into the app for now (backend gap 3).
 */
import { useEffect, useState } from 'react'
import type { AuditRow } from '@/api/types'
import { auditLabel, auditLog } from '@/flows/admin'
import { PageHeader } from '@/layouts'
import { clockTime, shortDate } from '@/lib/time'
import { ErrorState, LoadingState } from '@/ui'
import { Pager } from '../Pager'
import { NO_FILTERS, periodStart, type Filters } from './audit-filters'
import { AuditFilters } from './AuditFilters'

const PAGE_SIZE = 25
const cell = 'border-line border-b px-3 py-3 align-top'
const when = (iso: string) => `${shortDate(iso)}, ${clockTime(iso)}`
const dash = <small className="text-muted">—</small>

export default function AuditPage() {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<{ items: AuditRow[]; total: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true
    auditLog({
      userId: filters.userId || undefined,
      event: filters.event || undefined,
      from: periodStart(filters.period),
      page,
      pageSize: PAGE_SIZE,
    }).then(
      (r) => live && (setResult(r), setFailed(false)),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [filters, page, reload])

  return (
    <>
      <PageHeader
        title="Audit log"
        subtitle="Sign-ins, failures, changes and admin actions. Newest first."
      />
      <AuditFilters value={filters} onChange={(f) => (setFilters(f), setPage(1))} />
      {failed && (
        <ErrorState title="Couldn't load the audit log" onRetry={() => setReload((n) => n + 1)} />
      )}
      {!result && !failed && <LoadingState />}
      {result && (
        <>
          <table className="hidden w-full border-collapse text-sm md:table">
            <thead>
              <tr className="text-muted border-line border-y text-left text-xs">
                <th className="py-2.5 pr-3 pl-8 font-semibold">When</th>
                <th className="px-3 font-semibold">Event</th>
                <th className="px-3 font-semibold">Person</th>
                <th className="px-3 font-semibold">By admin</th>
                <th className="px-3 pr-6 font-semibold">IP</th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((a) => (
                <tr key={a.id} className="hover:bg-hover">
                  <td className={`${cell} pl-8 whitespace-nowrap`}>
                    <small className="text-muted text-[12.5px]">{when(a.createdAt)}</small>
                  </td>
                  <td className={cell}>
                    <b className="block font-semibold">{auditLabel(a.event)}</b>
                    <span className="text-muted font-mono text-[11.5px]">{a.event}</span>
                  </td>
                  <td className={cell}>
                    {a.userEmail ? (
                      <small className="text-ink-2">{a.userEmail as string}</small>
                    ) : (
                      dash
                    )}
                  </td>
                  <td className={cell}>
                    {a.actorEmail && a.actorId !== a.userId ? (
                      <small className="text-ink-2">{a.actorEmail as string}</small>
                    ) : (
                      dash
                    )}
                  </td>
                  <td className={`${cell} pr-6`}>
                    {a.ip ? (
                      <span className="text-muted font-mono text-[11.5px]">{a.ip as string}</span>
                    ) : (
                      dash
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="border-line border-t px-5 md:hidden">
            {result.items.map((a) => (
              <li key={a.id} className="border-line py-3 not-first:border-t">
                <b className="block text-sm font-semibold">{auditLabel(a.event)}</b>
                <small className="text-muted text-[12.5px]">
                  {(a.userEmail as string | null) ?? 'Settings'} · {when(a.createdAt)}
                </small>
              </li>
            ))}
          </ul>
          {!result.items.length && (
            <p className="text-muted px-5 py-6 text-sm md:px-8">Nothing in this period.</p>
          )}
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={result.total}
            onPage={setPage}
            labels={['Newer', 'Older']}
          />
        </>
      )}
    </>
  )
}
