/** The settings-style rows on a staff member's page: status, role, devices, sessions. */
import { useState } from 'react'
import { KeyRound, Monitor, ShieldCheck } from 'lucide-react'
import type { AdminUserWithDevices, Role } from '@/api/types'
import { act } from '@/features/admin/act'
import { setStaffRole } from '@/flows/admin'
import { SettingsLine, SettingsRow } from '@/layouts/app/SettingsRow'
import { relativeTime } from '@/lib/time'
import { ConfirmDialog, Segmented } from '@/ui'

type Props = {
  user: AdminUserWithDevices
  isMe: boolean
  recoveryPending: boolean
  onChanged(): void
}

function statusLine(
  u: AdminUserWithDevices,
  recoveryPending: boolean,
): { text: string; color: string; help: string } {
  if (recoveryPending)
    return {
      text: 'Waiting for a full recovery',
      color: 'var(--color-brand)',
      help: 'They lost their password and every device. Decide in Recoveries.',
    }
  if (u.status === 'disabled')
    return {
      text: 'Disabled',
      color: 'var(--color-bad)',
      help: "They can't sign in until you enable the account.",
    }
  if (u.status === 'locked')
    return {
      text: `Locked until ${new Date(u.lockedUntil as string).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`,
      color: 'var(--color-warn)',
      help: 'Locked after too many wrong passwords. It unlocks by itself, or you can unlock now.',
    }
  return { text: 'Active', color: 'var(--color-ok)', help: 'They can sign in as usual.' }
}

export function StaffSections({ user, isMe, recoveryPending, onChanged }: Props) {
  const [nextRole, setNextRole] = useState<Role | null>(null)
  const [busy, setBusy] = useState(false)
  const first = user.name.split(/\s+/)[0]
  const status = statusLine(user, recoveryPending)

  async function changeRole() {
    if (!nextRole) return
    setBusy(true)
    const done = await act(
      () => setStaffRole(user.id, nextRole),
      `${first} is now ${nextRole === 'admin' ? 'an admin' : 'staff'}`,
    )
    setBusy(false)
    setNextRole(null)
    if (done !== undefined) onChanged()
  }

  return (
    <>
      <SettingsRow title="Status" description={status.help}>
        <SettingsLine
          icon={<ShieldCheck />}
          title={<span style={{ color: status.color }}>{status.text}</span>}
          detail={
            user.failedAttempts ? `${user.failedAttempts} wrong passwords in a row` : undefined
          }
        />
        <SettingsLine
          icon={<KeyRound />}
          title="Last signed in"
          detail={user.lastLoginAt ? relativeTime(user.lastLoginAt as string) : 'Never'}
        />
      </SettingsRow>
      <SettingsRow
        title="Role"
        description="Admins can manage staff, approve recoveries and change settings."
      >
        <Segmented<Role>
          label="Role"
          value={user.role as Role}
          onChange={setNextRole}
          disabled={isMe}
          options={[
            { value: 'staff', label: 'Staff' },
            { value: 'admin', label: 'Admin' },
          ]}
        />
        {isMe && (
          <p className="text-muted mt-2 text-[12.5px]">
            You can't change your own role. Ask another admin.
          </p>
        )}
      </SettingsRow>
      <SettingsRow
        title="Devices"
        description={`Where ${first} can confirm it's them. You can't add or remove them.`}
      >
        {user.devices.length ? (
          user.devices.map((d) => (
            <SettingsLine
              key={d.id}
              icon={<KeyRound />}
              title={d.deviceName}
              detail={`Added ${relativeTime(d.createdAt)} · ${d.lastUsedAt ? `used ${relativeTime(d.lastUsedAt as string)}` : 'not used yet'}`}
            />
          ))
        ) : (
          <p className="text-muted text-sm">
            None. They'll set one up when they next sign in or recover.
          </p>
        )}
      </SettingsRow>
      <SettingsRow title="Sessions" description={`Places ${first} is signed in right now.`}>
        <SettingsLine
          icon={<Monitor />}
          title={
            user.activeSessions
              ? `${user.activeSessions} active ${user.activeSessions === 1 ? 'session' : 'sessions'}`
              : 'None'
          }
          detail={
            user.activeSessions
              ? 'Use "Sign out everywhere" to end them.'
              : 'Signed out everywhere.'
          }
        />
      </SettingsRow>
      <ConfirmDialog
        open={!!nextRole}
        icon={<ShieldCheck />}
        title={nextRole === 'admin' ? `Make ${first} an admin?` : `Make ${first} staff?`}
        description={
          nextRole === 'admin'
            ? "They'll be able to manage staff, approve recoveries and change settings. They still can't read anyone's vault."
            : 'They lose access to the admin pages.'
        }
        confirmLabel={nextRole === 'admin' ? 'Make admin' : 'Make staff'}
        busy={busy}
        onConfirm={changeRole}
        onCancel={() => setNextRole(null)}
      />
    </>
  )
}
