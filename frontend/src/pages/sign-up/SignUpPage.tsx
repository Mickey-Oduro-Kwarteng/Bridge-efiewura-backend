/**
 * /signup, step 1 of 3: name and work email, then "check your email".
 * The answer is the same whether or not the address already has a vault (nobody can probe who
 * works here), so the page always moves on to "check your email".
 */
import { useState, type FormEvent } from 'react'
import { ArrowRight, AtSign, UserRound } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { CheckEmail } from '@/features/email-link/CheckEmail'
import { startSignup } from '@/flows/sign-up'
import { AuthPanel } from '@/layouts'
import { useAction } from '@/lib/use-action'
import { paths } from '@/router/paths'
import { useSession } from '@/session/hooks'
import { Button, buttonClass, Notice, TextField } from '@/ui'

const domainOf = (email: string) => email.trim().toLowerCase().split('@')[1] ?? ''

export default function SignUpPage() {
  const { config } = useSession()
  const prefill = (useLocation().state as { email?: string } | null)?.email ?? ''
  const [name, setName] = useState('')
  const [email, setEmail] = useState(prefill)
  const [sent, setSent] = useState(false)
  const [tried, setTried] = useState(false)
  const action = useAction(async () => {
    await startSignup(name, email)
    setSent(true)
  })

  const domains = config?.allowedEmailDomains ?? []
  const nameError = name.trim().length < 2 ? 'Enter your full name.' : undefined
  const emailError = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ? 'Enter your work email.'
    : domains.length && !domains.includes(domainOf(email))
      ? `Use your work email (${domains.map((d) => `@${d}`).join(' or ')}).`
      : undefined

  function submit(e: FormEvent) {
    e.preventDefault()
    setTried(true)
    if (!nameError && !emailError) void action.run()
  }

  if (sent) {
    return (
      <CheckEmail
        email={email.trim().toLowerCase()}
        onResend={() => startSignup(name, email).then(() => undefined)}
        linkPath={paths.signUpConfirm}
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
      step={{ current: 1, total: 3, label: 'Your details' }}
      title="Create your vault"
      lead="For TheBridge staff. We'll email you a link to confirm it's really you."
      footer={
        <>
          <span>Already have a vault?</span>
          <Link to={paths.signIn} className={buttonClass({ variant: 'link' })}>
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} noValidate className="grid gap-3.5">
        <TextField
          label="Full name"
          icon={<UserRound />}
          size="auth"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={tried ? nameError : undefined}
          autoFocus
        />
        <TextField
          label="Work email"
          icon={<AtSign />}
          size="auth"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          hint={
            domains.length ? `Must end in ${domains.map((d) => `@${d}`).join(' or ')}` : undefined
          }
          error={tried ? emailError : undefined}
        />
        {action.error && <Notice tone="bad">{action.error}</Notice>}
        <Button type="submit" size="lg" block loading={action.busy} className="mt-1">
          Email me a link
          {!action.busy && <ArrowRight />}
        </Button>
      </form>
    </AuthPanel>
  )
}
