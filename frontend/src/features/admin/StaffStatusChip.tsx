import { Ban, CircleCheck, LifeBuoy, Lock } from 'lucide-react'
import type { AdminUser } from '@/api/types'
import { Chip } from '@/ui'

/** Active / Locked / Disabled, or "Recovery pending" (from the open recovery requests). */
export function StaffStatusChip({
  user,
  recoveryPending,
}: {
  user: Pick<AdminUser, 'status'>
  recoveryPending?: boolean
}) {
  if (recoveryPending)
    return (
      <Chip tone="brand" icon={<LifeBuoy />}>
        Recovery pending
      </Chip>
    )
  if (user.status === 'locked')
    return (
      <Chip tone="warn" icon={<Lock />}>
        Locked
      </Chip>
    )
  if (user.status === 'disabled')
    return (
      <Chip tone="bad" icon={<Ban />}>
        Disabled
      </Chip>
    )
  return (
    <Chip tone="ok" icon={<CircleCheck />}>
      Active
    </Chip>
  )
}
