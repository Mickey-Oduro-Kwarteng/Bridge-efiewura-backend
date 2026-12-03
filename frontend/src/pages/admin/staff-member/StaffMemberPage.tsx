/**
 * /admin/users/:id: one staff member. Unlock, sign out everywhere, disable, change role; each asks
 * for Face ID. No vault data, by design: admins can't read anyone's vault.
 */
import { useCallback, useEffect, useState } from 'react'
import { LockKeyhole } from 'lucide-react'
import { useParams } from 'react-router'
import type { AdminUserWithDevices, AuditRow } from '@/api/types'
import { usePendingRecoveries } from '@/features/admin/pending-recoveries'
import { auditLabel, auditLog, getStaff } from '@/flows/admin'
import { PageBody } from '@/layouts'
import { BackHeader } from '@/layouts/app/BackHeader'
import { SettingsLine, SettingsRow } from '@/layouts/app/SettingsRow'
import { relativeTime } from '@/lib/time'
import { paths } from '@/router/paths'
import { useSession } from '@/session/hooks'
import { ErrorState, LoadingState } from '@/ui'
import { activityIcon } from '@/features/activity/activity-icons'
import { PersonHeader } from './PersonHeader'
import { StaffSections } from './StaffSections'

export default function StaffMemberPage() {
  const { id = '' } = useParams()
  const { user: me } = useSession()
  const pending = usePendingRecoveries()
  const [user, setUser] = useState<AdminUserWithDevices | null>(null)
  const [activity, setActivity] = useState<AuditRow[]>([])
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    getStaff(id).then(setUser, () => setFailed(true))
    auditLog({ userId: id, pageSize: 6 }).then(
      (r) => setActivity(r.items),
      () => undefined,
    )
  }, [id])
  useEffect(load, [load])

  const back = <BackHeader to={paths.adminUsers} label="Staff & access" />
  if (failed)
    return (
      <>
        {back}
        <ErrorState title="Couldn't load this person" />
      </>
    )
  if (!user)
    return (
      <>
        {back}
        <LoadingState />
      </>
    )
  const isMe = me?.id === user.id
  const recoveryPending = !!pending?.some((r) => r.userId === user.id)

  return (
    <>
      {back}
      <PersonHeader user={user} isMe={isMe} onChanged={load} />
      <PageBody>
        <StaffSections user={user} isMe={isMe} recoveryPending={recoveryPending} onChanged={load} />
        <SettingsRow title="Recent activity" description="From the audit log.">
          {activity.length ? (
            activity.map((a) => {
              const { Icon, bad } = activityIcon(a.event)
              const by =
                a.actorEmail && a.actorId !== a.userId ? `by ${a.actorEmail as string}` : null
              return (
                <SettingsLine
                  key={a.id}
                  icon={<Icon />}
                  tone={bad ? 'bad' : 'brand'}
                  title={auditLabel(a.event)}
                  detail={[a.ip as string | null, by].filter(Boolean).join(' · ') || undefined}
                >
                  <small className="text-muted text-[12.5px] whitespace-nowrap">
                    {relativeTime(a.createdAt)}
                  </small>
                </SettingsLine>
              )
            })
          ) : (
            <p className="text-muted text-sm">Nothing yet.</p>
          )}
        </SettingsRow>
        <SettingsRow title="Vault">
          <p className="text-muted flex gap-2.5 text-[13.5px] leading-normal">
            <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 flex-none" />
            Admins can't see what's in anyone's vault. It's encrypted on their devices, so there's
            nothing here to show.
          </p>
        </SettingsRow>
      </PageBody>
    </>
  )
}
