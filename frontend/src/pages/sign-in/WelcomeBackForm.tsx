/**
 * "Welcome back, Ama": the vault is locked (page reload, "Lock", idle or remote sign-out) and we
 * still know who it was, so only the master password is asked for. Then the emailed code, as usual.
 */
import { useState, type FormEvent } from 'react'
import { ArrowRight, Clock } from 'lucide-react'
import { Link } from 'react-router'
import type { UserBrief } from '@/api/types'
import { signInPassword, type CodeStep } from '@/flows/sign-in'
import { AuthPanel } from '@/layouts'
import { useAction } from '@/lib/use-action'
import { paths } from '@/router/paths'
import { useSession } from '@/session/hooks'
import { Avatar, Button, buttonClass, Notice, PasswordField } from '@/ui'
import { reasonText, signInError, type SignInReason } from './messages'

type Props = {
  user: UserBrief
  reason: SignInReason
  onPassword(step: CodeStep): void
  /** "Not you?": forget them and show the full form. */
  onNotYou(): void
}

export function WelcomeBackForm({ user, reason, onPassword, onNotYou }: Props) {
  const { config } = useSession()
  const [password, setPassword] = useState('')
  const action = useAction(async () => {
    onPassword(await signInPassword(user.email, password))
  }, signInError)
  const note = reasonText(reason, config?.idleTimeoutMinutes ?? 10)
  const first = user.name.split(/\s+/)[0]

  function submit(e: FormEvent) {
    e.preventDefault()
    if (password) void action.run()
  }

  return (
    <AuthPanel
      title={
        <span className="flex items-center gap-3.5">
          <Avatar name={user.name} className="size-[52px]! text-[17px]!" />
          <span className="min-w-0">
            Welcome back, {first}
            <span className="text-muted block truncate font-sans text-sm font-normal tracking-normal">
              {user.email}
            </span>
          </span>
        </span>
      }
      footer={
        <>
          <button type="button" onClick={onNotYou} className={buttonClass({ variant: 'link' })}>
            Not you?
          </button>
          <span aria-hidden="true">·</span>
          <Link to={paths.recover} className={buttonClass({ variant: 'link' })}>
            Forgot it?
          </Link>
        </>
      }
    >
      {note && (
        <Notice icon={<Clock />} className="mt-3 mb-5">
          {note}
        </Notice>
      )}
      <form onSubmit={submit} className="mt-4 grid gap-3.5">
        {/* Lets password managers know whose password this is. */}
        <input type="email" autoComplete="username" value={user.email} readOnly hidden />
        <PasswordField
          label="Master password"
          size="auth"
          placeholder="Your master password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoFocus
        />
        {action.error && <Notice tone="bad">{action.error}</Notice>}
        <Button type="submit" size="lg" block loading={action.busy}>
          {action.busy ? 'Checking…' : 'Unlock'}
          {!action.busy && <ArrowRight />}
        </Button>
      </form>
    </AuthPanel>
  )
}
