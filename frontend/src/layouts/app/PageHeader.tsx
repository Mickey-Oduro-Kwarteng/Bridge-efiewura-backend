import type { ReactNode } from 'react'
import { PanelLeft } from 'lucide-react'
import { cn } from '@/lib/cn'
import { IconButton } from '@/ui'
import { toggleSidebar, useSidebar } from './sidebar/sidebar-store'

type Props = {
  title: ReactNode
  subtitle?: ReactNode
  /** Buttons on the right. */
  actions?: ReactNode
  /** Something above the title (a "← Vault" crumb). */
  crumb?: ReactNode
  /** Off when a BackHeader above already has the sidebar toggle. */
  toggle?: boolean
  className?: string
}

/** The page's title row. On desktop it starts with the sidebar's collapse/expand button. */
export function PageHeader({ title, subtitle, actions, crumb, toggle = true, className }: Props) {
  const { collapsed } = useSidebar()
  return (
    <header
      className={cn(
        'flex flex-wrap items-center gap-3.5 px-5 pt-[max(24px,env(safe-area-inset-top))] pb-3.5',
        'md:flex-nowrap md:px-8 md:pt-[22px] md:pb-5',
        className,
      )}
    >
      {toggle && (
        <IconButton
          label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          onClick={toggleSidebar}
          className="-ml-2 hidden! md:inline-grid!"
        >
          <PanelLeft />
        </IconButton>
      )}
      <div className="min-w-0 flex-1">
        {crumb}
        <h1 className="font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.8px]">
          {title}
        </h1>
        {subtitle && <p className="text-muted mt-[5px] text-sm">{subtitle}</p>}
      </div>
      {actions && (
        <div className="flex w-full items-center gap-3 md:ml-auto md:w-auto">{actions}</div>
      )}
    </header>
  )
}

/** Page content under the header: the standard side padding, room for the phone's bottom bar. */
export function PageBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('px-5 pt-1 pb-10 md:px-8', className)}>{children}</div>
}
