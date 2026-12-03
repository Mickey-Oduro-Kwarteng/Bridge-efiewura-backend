/**
 * "Check your email", after sign-up (and later the recovery requests). "Send again" waits a
 * minute: the backend sends one email per minute per address.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { MailCheck, RotateCw } from 'lucide-react'
import { formatClock } from '@/lib/time'
import { useAction } from '@/lib/use-action'
import { AuthPanel } from '@/layouts'
import { BigIcon, Button, Notice, toast } from '@/ui'
import { DevInboxLink } from './DevInboxLink'

const WAIT_SECONDS = 60

type Props = {
  email: string
  onResend(): Promise<void>
  /** Footer action, e.g. "Use another email". */
  footer?: ReactNode
  /** Development only: which page the emailed link opens. */
  linkPath?: string
}

export function CheckEmail({ email, onResend, footer, linkPath }: Props) {
  const [sentAt, setSentAt] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())
  const left = Math.max(0, WAIT_SECONDS * 1000 - (now - sentAt))

  useEffect(() => {
    if (left <= 0) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [left])

  const resend = useAction(async () => {
    await onResend()
    setSentAt(Date.now())
    setNow(Date.now())
    toast.show('We sent another link')
  })

  return (
    <AuthPanel
      centered
      media={
        <BigIcon className="mb-0">
          <MailCheck />
        </BigIcon>
      }
      title="Check your email"
      lead={
        <>
          We sent a link to <b className="text-ink">{email}</b>. Open it on this device. It works
          once and expires in 15 minutes.
        </>
      }
      footer={
        <>
          <span>Can't find it? Check your spam folder.</span>
          {footer && <span aria-hidden="true">·</span>}
          {footer}
        </>
      }
    >
      <ol className="mb-5 grid gap-2.5 text-left">
        {['Open the email from Efiewura', 'Press the link inside', 'Come back here to finish'].map(
          (s, i) => (
            <li key={s} className="text-ink-2 flex items-center gap-3 text-sm">
              <span className="bg-brand-soft text-brand grid size-[26px] flex-none place-items-center rounded-full text-[12.5px] font-bold">
                {i + 1}
              </span>
              {s}
            </li>
          ),
        )}
      </ol>
      {resend.error && (
        <Notice tone="bad" className="mb-3">
          {resend.error}
        </Notice>
      )}
      <Button
        variant="secondary"
        size="lg"
        block
        disabled={left > 0}
        loading={resend.busy}
        onClick={() => resend.run()}
      >
        {!resend.busy && <RotateCw />}
        {left > 0 ? `Send again in ${formatClock(left)}` : 'Send again'}
      </Button>
      <DevInboxLink email={email} linkPath={linkPath} />
    </AuthPanel>
  )
}
