import { useState } from 'react'
import { Lock, LogOut } from 'lucide-react'
import { Link } from 'react-router'
import { SignOutDialog } from '@/features/sign-out/SignOutDialog'
import { paths } from '@/router/paths'
import { useSession } from '@/session/hooks'
import { lock } from '@/session/session'
import { Avatar, IconButton } from '@/ui'
import { FADE } from './fade'

/**
 * Who is signed in (opens Account & security), then lock now and sign out of this device.
 * Collapsed, only the avatar shows, and it still opens the account page.
 */
export function MeRow() {
  const { user } = useSession()
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  if (!user) return null
  return (
    <div className="flex items-center gap-1 whitespace-nowrap">
      <Link
        to={paths.account}
        title="Account & security"
        className="rounded-control flex min-w-0 flex-1 items-center gap-3 py-1 pr-1 pl-2 transition-colors duration-150 hover:bg-white/8 group-data-[collapsed=true]/side:hover:bg-transparent focus-visible:outline-white"
      >
        <Avatar name={user.name} />
        <span className={`min-w-0 flex-1 leading-tight ${FADE}`}>
          <b className="block truncate text-sm font-semibold">{user.name}</b>
          <span className="text-xs text-white/45">{user.role === 'admin' ? 'Admin' : 'Staff'}</span>
        </span>
        <span className="sr-only">, account and security</span>
      </Link>
      <IconButton tone="onBlue" label="Lock vault" onClick={lock} className={FADE}>
        <Lock />
      </IconButton>
      <IconButton
        tone="onBlue"
        label="Sign out of this device"
        onClick={() => setConfirmSignOut(true)}
        className={FADE}
      >
        <LogOut />
      </IconButton>
      <SignOutDialog open={confirmSignOut} onCancel={() => setConfirmSignOut(false)} />
    </div>
  )
}
