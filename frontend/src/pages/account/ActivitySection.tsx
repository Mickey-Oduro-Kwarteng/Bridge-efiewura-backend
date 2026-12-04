/** Recent activity: sign-ins, failures and changes, newest first, a page at a time. */
import { useCallback, useEffect, useState } from 'react'
import type { ActivityRow } from '@/api/types'
import { myActivity } from '@/flows/account'
import { SettingsLine, SettingsRow } from '@/layouts/app/SettingsRow'
import { relativeTime } from '@/lib/time'
import { describeUserAgent } from '@/lib/user-agent'
import { Button, ErrorState, Spinner } from '@/ui'
import { activityIcon } from '@/features/activity/activity-icons'

const PAGE = 8

export function ActivitySection() {
  const [rows, setRows] = useState<ActivityRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')

  const load = useCallback((next: number) => {
    setState('loading')
    myActivity(next, PAGE).then(
      (res) => {
        setRows((r) => (next === 1 ? res.items : [...r, ...res.items]))
        setTotal(res.total)
        setPage(next)
        setState('ready')
      },
      () => setState('failed'),
    )
  }, [])

  useEffect(() => {
    myActivity(1, PAGE).then(
      (res) => {
        setRows(res.items)
        setTotal(res.total)
        setPage(1)
        setState('ready')
      },
      () => setState('failed'),
    )
  }, [])

  return (
    <SettingsRow
      title="Recent activity"
      description="Sign-ins, failures and changes, newest first."
    >
      {rows.map((r, i) => {
        const { Icon, bad } = activityIcon(r.event)
        const detail = [
          r.device ? describeUserAgent(r.device as string).label : null,
          r.ip as string | null,
          r.byAdmin ? 'by an admin' : null,
        ]
          .filter(Boolean)
          .join(' · ')
        return (
          <SettingsLine
            key={`${r.at}-${i}`}
            icon={<Icon />}
            tone={bad ? 'bad' : 'brand'}
            title={r.label}
            detail={detail || undefined}
          >
            <small className="text-muted text-[12.5px] whitespace-nowrap">
              {relativeTime(r.at)}
            </small>
          </SettingsLine>
        )
      })}
      {state === 'loading' && <Spinner className="mt-2" />}
      {state === 'failed' && (
        <ErrorState
          title="Couldn't load your activity"
          onRetry={() => load(page + 1 || 1)}
          className="py-4!"
        />
      )}
      {state === 'ready' && !rows.length && <p className="text-muted text-sm">Nothing yet.</p>}
      {state === 'ready' && rows.length < total && (
        <Button variant="ghost" size="sm" className="mt-2 -ml-3" onClick={() => load(page + 1)}>
          Show more
        </Button>
      )}
    </SettingsRow>
  )
}
