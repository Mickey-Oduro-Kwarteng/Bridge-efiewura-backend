/**
 * /account/password: current password, then the new one. Needs a fresh emailed-code check (asked for
 * automatically). Every other session is signed out; this one stays. Saved passwords don't change:
 * only the key that locks them is re-wrapped.
 */
import { useState } from 'react'
import { LogOut, Mail, MailCheck, Vault } from 'lucide-react'
import { useNavigate } from 'react-router'
import { NewPasswordForm } from '@/features/master-password/NewPasswordForm'
import { changeMasterPassword } from '@/flows/account'
import { StepUpCancelledError } from '@/flows/step-up'
import { PageHeader } from '@/layouts'
import { BackHeader } from '@/layouts/app/BackHeader'
import { useAction } from '@/lib/use-action'
import { paths } from '@/router/paths'
import { useSession } from '@/session/hooks'
import { PasswordField, toast } from '@/ui'
import { InfoLine, SideInfo } from './SideInfo'

export default function ChangePasswordPage() {
  const { user } = useSession()
  const navigate = useNavigate()
  const [current, setCurrent] = useState('')
  const [currentError, setCurrentError] = useState<string | undefined>()

  const change = useAction(async (next: string) => {
    if (!current) {
      setCurrentError('Enter your current master password.')
      return
    }
    setCurrentError(undefined)
    try {
      await changeMasterPassword(current, next)
    } catch (e) {
      if (e instanceof StepUpCancelledError) return // they chose "Not now"
      throw e
    }
    toast.show('Master password changed. Everywhere else was signed out.', { durationMs: 6_000 })
    navigate(paths.account)
  })

  return (
    <>
      <BackHeader to={paths.account} label="Account & security" />
      <PageHeader
        title="Change master password"
        subtitle="You'll stay signed in here. Everywhere else is signed out."
        toggle={false}
        className="md:pt-1!"
      />
      <div className="md:border-line grid md:grid-cols-[1fr_340px] md:border-t">
        <div className="grid max-w-[620px] content-start gap-3.5 px-5 pb-6 md:px-8 md:pt-[26px] md:pb-10">
          <PasswordField
            label="Current master password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            error={currentError}
            autoFocus
          />
          <NewPasswordForm
            who={{ name: user?.name, email: user?.email }}
            submitLabel={change.busy ? 'Changing…' : 'Change password'}
            onSubmit={change.run}
            busy={change.busy}
            error={change.error}
            autoFocus={false}
          />
        </div>
        <SideInfo>
          <InfoLine icon={<MailCheck />}>
            We'll email you a code to confirm if you last signed in or confirmed more than 5 minutes
            ago.
          </InfoLine>
          <InfoLine icon={<LogOut />}>
            Every other device and browser is signed out straight away.
          </InfoLine>
          <InfoLine icon={<Vault />}>
            Your saved passwords don't change, and nothing needs re-typing.
          </InfoLine>
          <InfoLine icon={<Mail />}>
            You'll get an email confirming the change, with a "This wasn't me" link.
          </InfoLine>
        </SideInfo>
      </div>
    </>
  )
}
