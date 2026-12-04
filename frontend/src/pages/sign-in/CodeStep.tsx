/**
 * Sign in, step 2 of 2: the 6-digit code emailed to the work address. Six digits submit on
 * their own. Wrong codes can be retried (the server counts tries); a dead end (sign-in timed
 * out, too many codes, account locked) offers "Start again".
 */
import { useState, type FormEvent } from 'react'
import { ArrowRight } from 'lucide-react'
import { isApiError } from '@/api/errors'
import { DevCodeButton } from '@/features/email-code/DevCodeButton'
import { ResendCodeButton } from '@/features/email-code/ResendCodeButton'
import type { CodeStep as Step } from '@/flows/sign-in'
import { AuthPanel } from '@/layouts'
import { useAction } from '@/lib/use-action'
import { Button, buttonClass, CodeField, Notice, toast } from '@/ui'
import { mustRestart, restartText, signInError } from './messages'

type Props = { step: Step; onRestart(): void }

export function CodeStep({ step, onRestart }: Props) {
  const [code, setCode] = useState('')
  const [sent, setSent] = useState({ at: step.sentAt, ...step.sent })
  const submit = useAction(async (value: string) => {
    try {
      await step.submitCode(value)
    } catch (e) {
      // Wrong or dead code: clear the boxes for the next try.
      if (isApiError(e, 'OTP_INVALID') || isApiError(e, 'OTP_EXPIRED')) setCode('')
      throw e
    }
  }, signInError)
  const resend = useAction(async () => {
    const next = await step.resend()
    setSent({ at: step.sentAt, ...next })
    setCode('')
    submit.clearError()
    toast.show('We sent a new code')
  }, signInError)

  const failure = submit.failure ?? resend.failure
  const error = submit.error ?? resend.error
  const deadEnd = mustRestart(failure)

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (code.length === 6) void submit.run(code)
  }

  return (
    <AuthPanel
      step={{ current: 2, total: 2, label: 'Email code' }}
      title="Check your email"
      lead={
        <>
          We sent a 6-digit code to <b className="text-ink">{sent.sentTo}</b>. It works once, for{' '}
          {sent.expiresInMinutes} minutes.
        </>
      }
      footer={
        <>
          <span>Signing in as {step.email}</span>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={onRestart} className={buttonClass({ variant: 'link' })}>
            Not you?
          </button>
        </>
      }
    >
      {deadEnd ? (
        <div className="mt-5 grid gap-3.5">
          <Notice tone="warn">{restartText(failure)}</Notice>
          <Button size="lg" block onClick={onRestart} autoFocus>
            Start again
          </Button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="mt-5 grid gap-3.5">
          <CodeField
            label="Sign-in code"
            value={code}
            onChange={setCode}
            onComplete={(value) => void submit.run(value)}
            error={error ?? undefined}
            busy={submit.busy}
            autoFocus
          />
          <Button type="submit" size="lg" block loading={submit.busy} disabled={code.length < 6}>
            {submit.busy ? 'Checking…' : 'Sign in'}
            {!submit.busy && <ArrowRight />}
          </Button>
          <ResendCodeButton
            sentAt={sent.at}
            waitSeconds={sent.resendAfterSeconds}
            busy={resend.busy}
            disabled={submit.busy}
            onResend={() => void resend.run()}
          />
          <DevCodeButton
            email={step.email}
            onCode={(value) => {
              setCode(value)
              void submit.run(value)
            }}
          />
        </form>
      )}
    </AuthPanel>
  )
}
