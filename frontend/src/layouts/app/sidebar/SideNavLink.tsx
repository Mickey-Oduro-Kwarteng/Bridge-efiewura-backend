import { Link } from 'react-router'
import { cn } from '@/lib/cn'
import { FADE } from './fade'
import type { NavItem } from './nav-items'

type Props = {
  item: NavItem
  active: boolean
  /** A quiet number on the right (items in the vault). */
  count?: number
  /** A cyan badge that needs attention (pending recoveries); a dot when collapsed. */
  badge?: number
}

/** One sidebar link. The active one is a white pill with blue text, and stays that way on hover. */
export function SideNavLink({ item, active, count, badge }: Props) {
  const Icon = item.icon
  return (
    <Link
      to={item.to}
      title={item.label}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'rounded-control relative flex h-[42px] w-full items-center gap-3.5 overflow-hidden pl-4 text-[14.5px] whitespace-nowrap focus-visible:outline-white',
        // shrinks to an icon-sized pill in step with the sidebar's slow collapse
        'ease-slow transition-[width,background-color,color] duration-[750ms,200ms,200ms]',
        'group-data-[collapsed=true]/side:w-[52px]',
        active
          ? 'text-brand shadow-pill bg-white font-semibold'
          : 'font-medium text-white/75 hover:bg-white/8 hover:text-white',
      )}
    >
      <Icon aria-hidden="true" className="size-5 flex-none" />
      <span className={FADE}>{item.label}</span>
      {count !== undefined && (
        <span className={cn('mr-3 ml-auto text-xs font-semibold opacity-65', FADE)}>{count}</span>
      )}
      {!!badge && (
        <span
          className={cn(
            'bg-signal text-night ease-slow grid place-items-center rounded-full font-bold transition-all duration-500',
            'mr-2.5 ml-auto h-5 min-w-5 px-1.5 text-[11.5px]',
            'group-data-[collapsed=true]/side:absolute group-data-[collapsed=true]/side:top-[7px] group-data-[collapsed=true]/side:left-[31px]',
            'group-data-[collapsed=true]/side:m-0 group-data-[collapsed=true]/side:size-[9px] group-data-[collapsed=true]/side:min-w-0 group-data-[collapsed=true]/side:p-0 group-data-[collapsed=true]/side:text-[0px]',
          )}
        >
          {badge}
          <span className="sr-only"> need attention</span>
        </span>
      )}
    </Link>
  )
}
