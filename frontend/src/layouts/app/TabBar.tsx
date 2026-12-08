/** Phone only: the blue bottom bar with a raised round "+" (Add password) in the middle. */
import { Link, useLocation } from 'react-router'
import {
  CircleUserRound,
  Plus,
  Trash2,
  UsersRound,
  Vault,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { paths } from '@/router/paths'
import { useSession } from '@/session/hooks'
import { ADMIN_NAV, MAIN_NAV, type NavId } from './sidebar/nav-items'

type Tab = { id: NavId; label: string; icon: LucideIcon }

const byId = (id: NavId) => [...MAIN_NAV, ...ADMIN_NAV].find((n) => n.id === id)!

function TabLink({ tab, active }: { tab: Tab; active: boolean }) {
  const Icon = tab.icon
  return (
    <Link
      to={byId(tab.id).to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'rounded-control relative grid min-w-14 justify-items-center gap-[3px] py-1.5 text-[10.5px] font-semibold transition-colors duration-250 focus-visible:outline-white',
        active ? 'text-white' : 'text-white/65',
      )}
    >
      <Icon aria-hidden="true" className="size-[21px]" />
      {tab.label}
      {active && (
        <span
          aria-hidden="true"
          className="bg-signal-light absolute -bottom-1.5 left-1/2 size-[5px] -translate-x-1/2 rounded-full"
        />
      )}
    </Link>
  )
}

export function TabBar() {
  const { pathname } = useLocation()
  const { user } = useSession()
  const left: Tab[] = [
    { id: 'vault', label: 'Vault', icon: Vault },
    { id: 'generator', label: 'Generate', icon: WandSparkles },
  ]
  const right: Tab[] = [
    { id: 'account', label: 'Account', icon: CircleUserRound },
    // Admins get Admin; everyone else gets Trash in that slot.
    user?.role === 'admin'
      ? { id: 'staff', label: 'Admin', icon: UsersRound }
      : { id: 'trash', label: 'Trash', icon: Trash2 },
  ]
  const isActive = (t: Tab) =>
    t.id === 'staff'
      ? ADMIN_NAV.some((n) => n.match(pathname))
      : byId(t.id).match(pathname) && pathname !== paths.vaultAdd

  return (
    <nav
      aria-label="Pages"
      className="bg-brand shadow-tabbar fixed inset-x-0 bottom-0 z-30 flex h-[calc(86px+env(safe-area-inset-bottom))] items-center justify-around rounded-t-[26px] px-3 pb-[calc(20px+env(safe-area-inset-bottom))] md:hidden"
    >
      {left.map((t) => (
        <TabLink key={t.id} tab={t} active={isActive(t)} />
      ))}
      <Link
        to={paths.vaultAdd}
        aria-label="Add password"
        title="Add password"
        className="border-brand text-brand shadow-raised -mt-[42px] grid size-[62px] place-items-center rounded-full border-[5px] bg-white focus-visible:outline-white"
      >
        <Plus aria-hidden="true" className="size-6" />
      </Link>
      {right.map((t) => (
        <TabLink key={t.id} tab={t} active={isActive(t)} />
      ))}
    </nav>
  )
}
