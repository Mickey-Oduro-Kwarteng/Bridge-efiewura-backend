import {
  LifeBuoy,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UsersRound,
  Vault,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react'
import { paths } from '@/router/paths'

export type NavId =
  'vault' | 'generator' | 'trash' | 'account' | 'staff' | 'recoveries' | 'audit' | 'settings'

export type NavItem = {
  id: NavId
  label: string
  to: string
  icon: LucideIcon
  /** Is this item the current page? */
  match(pathname: string): boolean
}

const under = (base: string) => (p: string) => p === base || p.startsWith(`${base}/`)

export const MAIN_NAV: NavItem[] = [
  {
    id: 'vault',
    label: 'Vault',
    to: paths.vault,
    icon: Vault,
    match: (p) => under(paths.vault)(p) && !under(paths.trash)(p),
  },
  {
    id: 'generator',
    label: 'Password generator',
    to: paths.generator,
    icon: WandSparkles,
    match: under(paths.generator),
  },
  { id: 'trash', label: 'Trash', to: paths.trash, icon: Trash2, match: under(paths.trash) },
  {
    id: 'account',
    label: 'Account & security',
    to: paths.account,
    icon: ShieldCheck,
    match: under(paths.account),
  },
]

export const ADMIN_NAV: NavItem[] = [
  {
    id: 'staff',
    label: 'Staff & access',
    to: paths.adminUsers,
    icon: UsersRound,
    match: under(paths.adminUsers),
  },
  {
    id: 'recoveries',
    label: 'Recoveries',
    to: paths.adminRecoveries,
    icon: LifeBuoy,
    match: under(paths.adminRecoveries),
  },
  {
    id: 'audit',
    label: 'Audit log',
    to: paths.adminAudit,
    icon: ScrollText,
    match: under(paths.adminAudit),
  },
  {
    id: 'settings',
    label: 'Settings',
    to: paths.adminSettings,
    icon: SlidersHorizontal,
    match: under(paths.adminSettings),
  },
]
