/**
 * The docked, brand-blue sidebar (desktop only). It collapses to icons with a slow ease-in-out;
 * the blue carries on as a frame around the white sheet (see AppShell).
 */
import { Link, useLocation } from 'react-router'
import { Logo, LogoBars } from '@/brand'
import { cn } from '@/lib/cn'
import { paths } from '@/router/paths'
import { usePendingRecoveries } from '@/features/admin/pending-recoveries'
import { useTrashCount } from '@/features/vault/trash-count'
import { useSession, useVault } from '@/session/hooks'
import { FADE } from './fade'
import { LockBox } from './LockBox'
import { MeRow } from './MeRow'
import { ADMIN_NAV, MAIN_NAV } from './nav-items'
import { SideNavLink } from './SideNavLink'
import { useSidebar } from './sidebar-store'

export function Sidebar() {
  const { collapsed } = useSidebar()
  const { pathname } = useLocation()
  const { user } = useSession()
  const vault = useVault()
  const vaultCount = vault.status === 'ready' ? vault.items.length : undefined
  const trashCount = useTrashCount() || undefined // hidden at 0
  const pending = usePendingRecoveries()?.length

  return (
    <aside
      aria-label="Main"
      data-collapsed={collapsed}
      className={cn(
        'group/side relative hidden flex-none overflow-hidden text-white md:flex',
        'ease-slow transition-[width] duration-750',
        collapsed ? 'w-[76px]' : 'w-[268px]',
      )}
    >
      <LogoBars
        from="#fff"
        to="#fff"
        className="pointer-events-none absolute -right-[50px] bottom-[90px] w-[220px] opacity-10"
      />
      <div className="relative flex h-full w-[268px] flex-none flex-col gap-[22px] px-3 pt-[18px] pb-3.5">
        <Link
          to={paths.vault}
          className="rounded-control flex h-10 items-center pl-[9px] focus-visible:outline-white"
        >
          <Logo tone="white" wordmarkClassName={FADE} />
          {/* The visible "Bridge Efiewura" plus where it goes (speech users say what they see). */}
          <span className="sr-only">, go to the vault</span>
        </Link>

        <nav aria-label="Pages" className="grid gap-[3px]">
          {MAIN_NAV.map((item) => (
            <SideNavLink
              key={item.id}
              item={item}
              active={item.match(pathname)}
              count={
                item.id === 'vault' ? vaultCount : item.id === 'trash' ? trashCount : undefined
              }
            />
          ))}
          {user?.role === 'admin' && (
            <>
              <div className="relative flex h-[30px] items-end pb-1.5 pl-4 text-[11px] font-bold tracking-[0.12em] text-white/45 uppercase">
                <span className={FADE}>Admin</span>
                <span
                  aria-hidden="true"
                  className="absolute bottom-3 left-4 h-px w-5 bg-white/75 opacity-0 transition-opacity duration-300 group-data-[collapsed=true]/side:opacity-50"
                />
              </div>
              {ADMIN_NAV.map((item) => (
                <SideNavLink
                  key={item.id}
                  item={item}
                  active={item.match(pathname)}
                  badge={item.id === 'recoveries' ? pending : undefined}
                />
              ))}
            </>
          )}
        </nav>

        <LockBox />
        <MeRow />
      </div>
    </aside>
  )
}
