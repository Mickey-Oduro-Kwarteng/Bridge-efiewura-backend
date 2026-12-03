import { Lock } from 'lucide-react'
import { useSession } from '@/session/hooks'
import { lock } from '@/session/session'
import { Avatar, IconButton } from '@/ui'
import { FADE } from './fade'

/** Who is signed in, and a button that locks the vault now. */
export function MeRow() {
  const { user } = useSession()
  if (!user) return null
  return (
    <div className="flex items-center gap-3 pr-1 pl-2 whitespace-nowrap">
      <Avatar name={user.name} />
      <div className={`min-w-0 flex-1 leading-tight ${FADE}`}>
        <b className="block truncate text-sm font-semibold">{user.name}</b>
        <span className="text-xs text-white/45">{user.role === 'admin' ? 'Admin' : 'Staff'}</span>
      </div>
      <IconButton tone="onBlue" label="Lock vault" onClick={lock} className={FADE}>
        <Lock />
      </IconButton>
    </div>
  )
}
