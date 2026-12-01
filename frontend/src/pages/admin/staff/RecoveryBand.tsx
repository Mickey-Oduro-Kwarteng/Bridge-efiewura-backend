/** A full recovery waiting for approval: a blue band across the page, not a card. */
import { LifeBuoy } from 'lucide-react'
import type { AdminRecovery } from '@/api/types'
import { LogoBars } from '@/brand'
import { RecoveryDecision } from '@/features/admin/RecoveryDecision'
import { relativeTime } from '@/lib/time'

export function RecoveryBand({ recovery, more }: { recovery: AdminRecovery; more: number }) {
  return (
    <section className="relative mb-[18px] flex flex-wrap items-center gap-4 overflow-hidden bg-[linear-gradient(120deg,#020887_0%,#1F35E0_70%,#3A6BFF_100%)] px-5 py-[18px] text-white md:mx-8 md:mb-[22px] md:flex-nowrap md:rounded-[18px] md:px-[22px]">
      <LogoBars
        from="#fff"
        to="#fff"
        className="pointer-events-none absolute -top-[110px] -right-[60px] w-[300px] opacity-14"
      />
      <span
        className="grid size-[38px] flex-none place-items-center rounded-[11px] bg-white/14"
        aria-hidden="true"
      >
        <LifeBuoy className="size-[18px]" />
      </span>
      <div className="relative min-w-0 flex-[1_1_calc(100%-60px)] md:flex-1">
        <b className="text-[15px]">{recovery.name} needs a full recovery</b>
        <p className="mt-[3px] text-[13.5px] opacity-82">
          They lost their password and every device. Check with them in person or by phone first.
          Expires {relativeTime(recovery.expiresAt)}.
          {more > 0 && ` ${more} more waiting in Recoveries.`}
        </p>
      </div>
      <RecoveryDecision
        recovery={recovery}
        onBlue
        className="relative ml-[54px] flex gap-2 md:ml-0"
      />
    </section>
  )
}
