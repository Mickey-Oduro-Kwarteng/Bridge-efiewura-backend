/** Who this is, and the things an admin can do: unlock, sign out everywhere, disable / enable. */
import { useState } from 'react'
import { Ban, LockOpen, LogOut, RotateCcw } from 'lucide-react'
import type { AdminUserWithDevices } from '@/api/types'
import { act } from '@/features/admin/act'
import { setStaffActive, signOutStaffEverywhere, unlockStaff } from '@/flows/admin'
import { Avatar, Button, ConfirmDialog } from '@/ui'

type Props = { user: AdminUserWithDevices; isMe: boolean; onChanged(): void }
type Pending = 'unlock' | 'signout' | 'disable' | 'enable' | null

const since = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

export function PersonHeader({ user, isMe, onChanged }: Props) {
  const [busy, setBusy] = useState<Pending>(null)
  const [confirm, setConfirm] = useState<'signout' | 'disable' | null>(null)
  const first = user.name.split(/\s+/)[0]

  async function run(kind: Exclude<Pending, null>) {
    setBusy(kind)
    const done =
      kind === 'unlock'
        ? await act(() => unlockStaff(user.id), `${first} can sign in again`)
        : kind === 'signout'
          ? await act(() => signOutStaffEverywhere(user.id), `${first} was signed out everywhere`)
          : await act(
              () => setStaffActive(user.id, kind === 'enable'),
              kind === 'enable' ? `${first}'s account is on again` : `${first}'s account is off`,
            )
    setBusy(null)
    setConfirm(null)
    if (done !== undefined) onChanged()
  }

  return (
    <section className="flex flex-wrap items-center gap-[18px] px-5 pb-[18px] md:px-8 md:pb-6">
      <Avatar name={user.name} className="size-[52px]! text-lg! md:size-16! md:text-[21px]!" />
      <div className="min-w-0">
        <h1 className="font-display mb-1 text-2xl leading-[1.1] font-extrabold tracking-[-0.7px] md:text-[30px]">
          {user.name}
          {isMe && (
            <span className="text-muted ml-2 font-sans text-sm font-medium tracking-normal">
              (you)
            </span>
          )}
        </h1>
        <div className="text-muted text-[13.5px]">
          {user.email} · {user.role === 'admin' ? 'admin' : 'staff'} since {since(user.createdAt)}
        </div>
      </div>
      <div className="flex w-full flex-wrap gap-2.5 md:ml-auto md:w-auto">
        {user.status === 'locked' && (
          <Button loading={busy === 'unlock'} onClick={() => run('unlock')}>
            {busy !== 'unlock' && <LockOpen />}
            Unlock
          </Button>
        )}
        {user.activeSessions > 0 && !isMe && (
          <Button variant="secondary" onClick={() => setConfirm('signout')}>
            <LogOut />
            Sign out everywhere
          </Button>
        )}
        {!isMe &&
          (user.active ? (
            <Button variant="danger" onClick={() => setConfirm('disable')}>
              <Ban />
              Disable
            </Button>
          ) : (
            <Button variant="secondary" loading={busy === 'enable'} onClick={() => run('enable')}>
              {busy !== 'enable' && <RotateCcw />}
              Enable
            </Button>
          ))}
      </div>
      <ConfirmDialog
        open={confirm === 'signout'}
        icon={<LogOut />}
        title={`Sign ${first} out everywhere?`}
        description="Every session ends straight away. They can sign in again with their password and Face ID."
        confirmLabel="Sign out everywhere"
        busy={busy === 'signout'}
        onConfirm={() => run('signout')}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'disable'}
        tone="danger"
        icon={<Ban />}
        title={`Disable ${first}'s account?`}
        description="They're signed out straight away and can't sign in until you enable it again. Their vault stays as it is."
        confirmLabel="Disable account"
        busy={busy === 'disable'}
        onConfirm={() => run('disable')}
        onCancel={() => setConfirm(null)}
      />
    </section>
  )
}
