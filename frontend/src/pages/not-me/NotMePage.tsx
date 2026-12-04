/**
 * /security/not-me?token=… from every security email and sign-in code email (password changed,
 * recovery, a code you didn't ask for).
 * One press signs the account out everywhere and tells IT. Works whether or not this browser is
 * signed in, so it isn't behind the "already signed in" redirect.
 */
import { useState } from 'react'
import { CircleCheck, LogOut, ShieldAlert } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { reportNotMe } from '@/flows/recovery'
import { AuthPanel } from '@/layouts'
import { useAction } from '@/lib/use-action'
import { paths } from '@/router/paths'
import { markSignedOut, sessionStore } from '@/session/session'
import { BigIcon, Button, buttonClass, Notice } from '@/ui'

const NEXT = [
  'Sign in and change your master password',
  'Tell IT about any sign-in codes you didn’t ask for',
  'Answer IT when they get in touch',
]

export default function NotMePage() {
  const token = useSearchParams()[0].get('token') ?? ''
  const [done, setDone] = useState(false)
  const report = useAction(async () => {
    await reportNotMe(token)
    // The server ended every session, this browser's too.
    if (sessionStore.get().status !== 'signed-out') markSignedOut('session-ended')
    setDone(true)
  })

  if (done) {
    return (
      <AuthPanel
        centered
        media={
          <BigIcon tone="ok">
            <CircleCheck />
          </BigIcon>
        }
        title="Done. You're signed out everywhere"
        lead="IT has been told and will contact you. What to do now:"
      >
        <ol className="mb-5 grid gap-2.5 text-left">
          {NEXT.map((s, i) => (
            <li key={s} className="text-ink-2 flex items-center gap-3 text-sm">
              <span className="bg-brand-soft text-brand grid size-[26px] flex-none place-items-center rounded-full text-[12.5px] font-bold">
                {i + 1}
              </span>
              {s}
            </li>
          ))}
        </ol>
        <Link to={paths.signIn} className={buttonClass({ size: 'lg', block: true })}>
          Sign in
        </Link>
      </AuthPanel>
    )
  }

  return (
    <AuthPanel
      centered
      media={
        <BigIcon tone="bad">
          <ShieldAlert />
        </BigIcon>
      }
      title="Wasn't you?"
      lead="We'll sign your account out on every device straight away and tell IT. Your saved passwords stay safe; they're encrypted and nobody else can read them."
      footer={
        <Link to={paths.signIn} className={buttonClass({ variant: 'link' })}>
          It was me, never mind
        </Link>
      }
    >
      {!token && (
        <Notice tone="bad" className="mb-3.5">
          This link is missing part of its address. Open it again from the email.
        </Notice>
      )}
      {report.error && (
        <Notice tone="bad" className="mb-3.5">
          {report.error}
        </Notice>
      )}
      <Button
        size="lg"
        block
        className="bg-bad! shadow-none!"
        disabled={!token}
        loading={report.busy}
        onClick={() => report.run()}
      >
        {!report.busy && <LogOut />}
        Sign me out everywhere
      </Button>
    </AuthPanel>
  )
}
