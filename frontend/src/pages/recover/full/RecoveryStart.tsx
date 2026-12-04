/**
 * "Forgot your master password?": ask for the work email and send a link. The answer is always
 * "check your email", so this can't reveal who has an account.
 */
import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, AtSign } from 'lucide-react'
import { Link } from 'react-router'
import { CheckEmail } from '@/features/email-link/CheckEmail'
import { startFullRecovery } from '@/flows/recovery'
import { AuthPanel } from '@/layouts'
import { useAction } from '@/lib/use-action'
import { paths } from '@/router/paths'
import { Button, buttonClass, Notice, TextField } from '@/ui'

export function RecoveryStart() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const send = useAction(async () => {
    await startFullRecovery(email)
    setSent(true)
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    if (email.trim()) void send.run()
  }

  if (sent) {
    return (
      <CheckEmail
        email={email.trim().toLowerCase()}
        onResend={() => startFullRecovery(email).then(() => undefined)}
        linkPath={paths.recoverFull}
        footer={
          <button
            type="button"
            onClick={() => setSent(false)}
            className={buttonClass({ variant: 'link' })}
          >
            Use another email
          </button>
        }
      />
    )
  }

  return (
    <AuthPanel
      title="Forgot your master password?"
      lead="We'll email you a link. Open it in the browser you'll use from now on. An admin then checks it's really you before anything changes. Your saved passwords stay safe."
      footer={
        <Link to={paths.signIn} className={buttonClass({ variant: 'link' }, 'gap-1.5')}>
          <ArrowLeft />
          Back to sign in
        </Link>
      }
    >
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
        {send.error && <Notice tone="bad">{send.error}</Notice>}
        <Button type="submit" size="lg" block loading={send.busy}>
          Email me a link
          {!send.busy && <ArrowRight />}
        </Button>
      </form>
    </AuthPanel>
  )
}
