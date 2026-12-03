/** /account: settings as rows. Profile, devices, master password, sessions, activity. */
import { useEffect, useState } from 'react'
import { KeyRound } from 'lucide-react'
import { Link } from 'react-router'
import type { Account, Passkey } from '@/api/types'
import { myAccount } from '@/flows/account'
import { PageBody, PageHeader } from '@/layouts'
import { SettingsRow } from '@/layouts/app/SettingsRow'
import { paths } from '@/router/paths'
import { useSession } from '@/session/hooks'
import { buttonClass, ErrorState, LoadingState } from '@/ui'
import { ActivitySection } from './ActivitySection'
import { DevicesSection } from './DevicesSection'
import { ProfileSection } from './ProfileSection'
import { SessionsSection } from './SessionsSection'

export default function AccountPage() {
  const { user } = useSession()
  const [account, setAccount] = useState<Account | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    myAccount().then(setAccount, () => setFailed(true))
  }, [])

  return (
    <>
      <PageHeader title="Account & security" subtitle={user?.email} />
      <PageBody>
        {failed && <ErrorState title="Couldn't load your account" />}
        {!account && !failed && <LoadingState />}
        {account && (
          <>
            <ProfileSection account={account} />
            <DevicesSection
              devices={account.devices as Passkey[]}
              onChange={(devices) => setAccount({ ...account, devices })}
            />
            <SettingsRow
              title="Master password"
              description="Changing it signs you out everywhere else. Your saved passwords stay as they are."
            >
              <Link to={paths.accountPassword} className={buttonClass({ variant: 'secondary' })}>
                <KeyRound />
                Change master password
              </Link>
            </SettingsRow>
            <SessionsSection />
            <ActivitySection />
          </>
        )}
      </PageBody>
    </>
  )
}
