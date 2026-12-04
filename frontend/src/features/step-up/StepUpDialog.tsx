/**
 * The step-up dialog: emails a code as it opens, then asks for it. Six digits submit on their
 * own. Wrong codes can be retried; a locked account ends the action (and the session).
 */
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MailCheck } from 'lucide-react'
import { isApiError } from '@/api/errors'
import type { StepUpCheck } from '@/flows/step-up'
import { errorMessage } from '@/lib/error-message'
import { useSession } from '@/session/hooks'
import { BigIcon, Button, CodeField, Dialog, Notice, toast } from '@/ui'
import { DevCodeButton } from '../email-code/DevCodeButton'
import { ResendCodeButton } from '../email-code/ResendCodeButton'

type Sent = { to: string; at: number; wait: number }
type Props = { check: StepUpCheck; onDone(): void; onCancel(reason?: unknown): void }

export function StepUpDialog({ check, onDone, onCancel }: Props) {
  const { user } = useSession()
  const [sent, setSent] = useState<Sent | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<'send' | 'verify' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [blocked, setBlocked] = useState(false) // too many codes: only "Not now" is left
  const started = useRef(false)

  async function send(first = false) {
    setBusy('send')
    setError(null)
    try {
      const r = await check.send()
      setSent({ to: r.sentTo, at: Date.now(), wait: r.resendAfterSeconds })
      setCode('')
      if (!first) toast.show('We sent a new code')
    } catch (e) {
      if (isApiError(e, 'OTP_COOLDOWN') && first) {
        // One was sent moments ago and still works: ask for that one.
        const left = e.retryAfterSeconds ?? 30
        setSent({
          to: user?.email ?? 'your work email',
          at: Date.now() - (30 - left) * 1000,
          wait: 30,
        })
      } else {
        setBlocked(isApiError(e, 'OTP_LIMIT'))
        setError(errorMessage(e))
      }
    } finally {
      setBusy(null)
    }
  }

  async function verify(value: string) {
    setBusy('verify')
    setError(null)
    try {
      await check.verify(value)
      onDone()
    } catch (e) {
      if (isApiError(e, 'ACCOUNT_LOCKED') || isApiError(e, 'NOT_SIGNED_IN')) return onCancel(e)
      setCode('')
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  useEffect(() => {
    if (started.current) return // StrictMode runs effects twice: send one code
    started.current = true
    void send(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function submit(e: FormEvent) {
    e.preventDefault()
    if (code.length === 6) void verify(code)
  }

  const waiting = !sent && !blocked
  return (
    <Dialog
      open
      onClose={busy === 'verify' ? undefined : () => onCancel()}
      media={
        <BigIcon className="mb-0">
          <MailCheck />
        </BigIcon>
      }
      title="Confirm it's you"
      description={
        sent ? (
          <>
            This is a sensitive change. We emailed a 6-digit code to{' '}
            <b className="text-ink">{sent.to}</b>. Enter it to continue.
          </>
        ) : (
          'This is a sensitive change. We’re emailing you a 6-digit code…'
        )
      }
    >
      <form onSubmit={submit} className="grid gap-3">
        {blocked ? (
          <Notice tone="bad">{error}</Notice>
        ) : (
          <CodeField
            label="Confirmation code"
            value={code}
            onChange={setCode}
            onComplete={(value) => void verify(value)}
            error={error ?? undefined}
            busy={busy === 'verify'}
            autoFocus
          />
        )}
        {!blocked && (
          <Button
            type="submit"
            size="lg"
            block
            loading={busy === 'verify'}
            disabled={waiting || code.length < 6}
          >
            Confirm
          </Button>
        )}
        {sent && !blocked && (
          <ResendCodeButton
            sentAt={sent.at}
            waitSeconds={sent.wait}
            busy={busy === 'send'}
            disabled={busy === 'verify'}
            onResend={() => void send()}
          />
        )}
        <Button variant="ghost" block onClick={() => onCancel()} disabled={busy === 'verify'}>
          Not now
        </Button>
        {sent && user && (
          <DevCodeButton
            email={user.email}
            onCode={(value) => {
              setCode(value)
              void verify(value)
            }}
          />
        )}
      </form>
    </Dialog>
  )
}
