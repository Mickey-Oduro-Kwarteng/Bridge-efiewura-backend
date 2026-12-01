/** Sign in, step 1 of 2: work email and master password. */
import { useState, type FormEvent } from 'react'
import { ArrowRight, AtSign, Clock } from 'lucide-react'
import { Link } from 'react-router'
import { signInPassword, type PasswordStep } from '@/flows/sign-in'
import { AuthPanel } from '@/layouts'
import { useAction } from '@/lib/use-action'
import { paths } from '@/router/paths'
import { useSession } from '@/session/hooks'
import { Button, buttonClass, Notice, PasswordField, TextField } from '@/ui'
import { reasonText, signInError, type SignInReason } from './messages'

type Props = { reason: SignInReason; onPassword(step: PasswordStep): void }

export function PasswordForm({ reason, onPassword }: Props) {
  const { config } = useSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const action = useAction(async () => {
    onPassword(await signInPassword(email, password))
  }, signInError)
  const note = reasonText(reason, config?.idleTimeoutMinutes ?? 10)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (email.trim() && password) void action.run()
  }

  return (
    <AuthPanel
      step={{ current: 1, total: 2, label: 'Master password' }}
      title="Welcome back"
      lead="Sign in with your TheBridge work email."
      footer={
        <>
          <Link to={paths.recover} className={buttonClass({ variant: 'link' })}>
            Can't sign in?
          </Link>
          <span aria-hidden="true">·</span>
          <span>New here?</span>
          <Link to={paths.signUp} className={buttonClass({ variant: 'link' })}>
            Create your vault
          </Link>
        </>
      }
    >
      {note && (
        <Notice icon={<Clock />} className="mb-4">
          {note}
        </Notice>
      )}
      <form onSubmit={submit} className="grid gap-3.5">
        <TextField
          label="Work email"
          icon={<AtSign />}
          size="auth"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoFocus
        />
        <PasswordField
          label="Master password"
          size="auth"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {action.error && <Notice tone="bad">{action.error}</Notice>}
        <Button type="submit" size="lg" block loading={action.busy} className="mt-1.5">
          {action.busy ? 'Checking…' : 'Continue'}
          {!action.busy && <ArrowRight />}
        </Button>
      </form>
    </AuthPanel>
  )
}
