/** An icon for each kind of activity (backend event names, e.g. "signin.completed"). */
import {
  Activity,
  Lock,
  KeyRound,
  LifeBuoy,
  LogIn,
  LogOut,
  ScanFace,
  ShieldAlert,
  Smartphone,
  UserCog,
  X,
  type LucideIcon,
} from 'lucide-react'

export function activityIcon(event: string): { Icon: LucideIcon; bad: boolean } {
  const bad = /failed|locked|not_me|disabled/.test(event)
  if (/failed/.test(event)) return { Icon: X, bad }
  if (event === 'security.not_me') return { Icon: ShieldAlert, bad }
  if (/locked/.test(event)) return { Icon: Lock, bad }
  if (event.startsWith('signin')) return { Icon: LogIn, bad }
  if (event.startsWith('signout') || event === 'session.ended') return { Icon: LogOut, bad }
  if (event.startsWith('stepup')) return { Icon: ScanFace, bad }
  if (event.startsWith('passkey')) return { Icon: Smartphone, bad }
  if (event.startsWith('password')) return { Icon: KeyRound, bad }
  if (event.startsWith('recovery')) return { Icon: LifeBuoy, bad }
  if (event.startsWith('admin')) return { Icon: UserCog, bad }
  return { Icon: Activity, bad }
}
