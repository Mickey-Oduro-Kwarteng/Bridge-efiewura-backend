/**
 * The first step of "I lost my device" and "I lost both": ask for the work email, send a link.
 * The answer is always "check your email", so this can't reveal who has an account.
 */
import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, AtSign } from 'lucide-react'
import { Link } from 'react-router'
import { CheckEmail } from '@/features/email-link/CheckEmail'
import { startDeviceRecovery, startFullRecovery } from '@/flows/recovery'
import { AuthPanel } from '@/layouts'
import { useAction } from '@/lib/use-action'
import { paths } from '@/router/paths'
import { Button, buttonClass, Notice, TextField } from '@/ui'

const TEXT = {
  device: {
    eyebrow: 'Lost device',
    title: 'Add this device with an email link',
    lead: "Enter your work email and we'll send a link. You'll also need your master password.",
  },
  full: {
    eyebrow: 'Lost password and devices',
    title: 'Ask an admin to recover your vault',
    lead: "We'll email you a link. Open it on the device you'll use from now on; then an admin checks it's really you before anything changes.",
  },
}

export function EmailLinkStart({ mode }: { mode: 'device' | 'full' }) {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const start = mode === 'device' ? startDeviceRecovery : startFullRecovery
  const send = useAction(async () => {
    await start(email)
    setSent(true)
  })
  const t = TEXT[mode]

  function submit(e: FormEvent) {
    e.preventDefault()
    if (email.trim()) void send.run()
  }

  if (sent) {
    return (
      <CheckEmail
        email={email.trim().toLowerCase()}
        onResend={() => start(email).then(() => undefined)}
        linkPath={mode === 'device' ? paths.recoverDevice : paths.recoverFull}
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
      title={t.title}
      lead={t.lead}
      footer={
        <Link to={paths.recover} className={buttonClass({ variant: 'link' }, 'gap-1.5')}>
          <ArrowLeft />
          Other ways back in
        </Link>
      }
    >
      <p className="text-muted -mt-1 mb-4 text-xs font-semibold tracking-[0.08em] uppercase">
        {t.eyebrow}
      </p>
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
