import type { ReactNode } from 'react'
import { ArrowLeft, PanelLeft } from 'lucide-react'
import { Link } from 'react-router'
import { IconButton } from '@/ui'
import { toggleSidebar, useSidebar } from './sidebar/sidebar-store'

type Props = { to: string; label: string; actions?: ReactNode }

/** The top row of a sub-page: sidebar toggle, "← Vault", and actions on the right. */
export function BackHeader({ to, label, actions }: Props) {
  const { collapsed } = useSidebar()
  return (
    <header className="flex items-center gap-3.5 px-5 pt-[max(20px,env(safe-area-inset-top))] pb-2 md:px-8 md:pt-[22px]">
      <IconButton
        label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        aria-expanded={!collapsed}
        onClick={toggleSidebar}
        className="-ml-2 hidden! md:inline-grid!"
      >
        <PanelLeft />
      </IconButton>
      <Link
        to={to}
        className="border-edge text-ink-2 hover:bg-hover hover:text-ink inline-flex h-9 items-center gap-2 rounded-[10px] border bg-white pr-3 pl-[9px] text-[13.5px] font-semibold transition-colors"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {label}
      </Link>
      {actions && <div className="ml-auto flex items-center gap-2.5">{actions}</div>}
    </header>
  )
}
