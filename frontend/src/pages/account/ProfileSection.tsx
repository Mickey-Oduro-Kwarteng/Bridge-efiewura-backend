import { ShieldCheck, TriangleAlert } from 'lucide-react'
import type { Account } from '@/api/types'
import { SettingsRow } from '@/layouts/app/SettingsRow'
import { Avatar, Chip } from '@/ui'

const monthYear = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

/** Who you are, and whether an admin could recover the vault if you lost everything. */
export function ProfileSection({ account }: { account: Account }) {
  return (
    <SettingsRow title="Profile" description="From your TheBridge account.">
      <div className="flex flex-wrap items-center gap-4">
        <Avatar name={account.name} className="size-14! text-[19px]!" />
        <div className="min-w-0 flex-1">
          <b className="block text-[17px]">{account.name}</b>
          <span className="text-muted text-[13.5px]">
            {account.role === 'admin' ? 'Admin' : 'Staff'} · member since{' '}
            {monthYear(account.createdAt)}
          </span>
        </div>
        {account.needsCompanyCopy ? (
          <span title="Change your master password once to finish setting up company recovery.">
            <Chip tone="warn" icon={<TriangleAlert />}>
              Recovery not set up
            </Chip>
          </span>
        ) : (
          <span title="If you lose your password and every device, an admin can recover your vault.">
            <Chip tone="ok" icon={<ShieldCheck />}>
              Recovery ready
            </Chip>
          </span>
        )}
      </div>
    </SettingsRow>
  )
}
