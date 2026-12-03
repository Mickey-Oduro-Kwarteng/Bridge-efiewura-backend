/** What the full-recovery page shows in each state: waiting, approved, or over. */
import { RefreshCw } from 'lucide-react'
import { NewPasswordForm } from '@/features/master-password/NewPasswordForm'
import { clockTime, relativeTime } from '@/lib/time'
import { Button, Notice, Spinner } from '@/ui'

export function Waiting({
  createdAt,
  expiresAt,
  checking,
  onCheck,
}: {
  createdAt: string | null
  expiresAt: string
  checking: boolean
  onCheck(): void
}) {
  const sent = createdAt
    ? `Requested ${relativeTime(createdAt) === 'just now' ? 'just now' : `at ${clockTime(createdAt)}`} · `
    : ''
  return (
    <>
      <h1 className="font-display mb-1.5 text-[26px] leading-[1.12] font-extrabold tracking-[-0.8px] md:text-[28px]">
        Waiting for an admin
      </h1>
      <p className="text-ink-2 mb-4 text-sm leading-normal md:text-[14.5px]">
        An admin will check it's really you, usually in person or by phone. Keep this browser: only
        it can finish this recovery.
      </p>
      <div
        role="status"
        className="border-brand flex items-center gap-3.5 rounded-2xl border bg-white px-4 py-3.5"
      >
        <Spinner />
        <div className="min-w-0 flex-1">
          <b className="text-brand block text-sm">Checking every 30 seconds</b>
          <span className="text-muted text-[13px]">
            {sent}expires {relativeTime(expiresAt)}
          </span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          loading={checking}
          onClick={onCheck}
          aria-label="Check now"
        >
          {!checking && <RefreshCw />}
          <span className="max-md:hidden">Check now</span>
        </Button>
      </div>
    </>
  )
}

export function Approved({
  onSubmit,
  busy,
  error,
}: {
  onSubmit(password: string): Promise<void>
  busy: boolean
  error: string | null
}) {
  return (
    <>
      <h1 className="font-display mb-4 text-[26px] leading-[1.12] font-extrabold tracking-[-0.8px] md:text-[28px]">
        Approved. Set a new master password
      </h1>
      <NewPasswordForm
        who={{}}
        submitLabel={busy ? 'Opening your vault…' : 'Continue to Face ID'}
        onSubmit={onSubmit}
        busy={busy}
        error={error}
      />
    </>
  )
}

export function Over({
  title,
  reason,
  text,
  action,
}: {
  title: string
  reason?: string | null
  text: string
  action: React.ReactNode
}) {
  return (
    <>
      <h1 className="font-display mb-3 text-[26px] leading-[1.12] font-extrabold tracking-[-0.8px] md:text-[28px]">
        {title}
      </h1>
      {reason ? (
        <Notice tone="bad" title="Reason from your admin" className="mb-4">
          {reason}
        </Notice>
      ) : (
        <p className="text-ink-2 mb-4 text-sm leading-normal md:text-[14.5px]">{text}</p>
      )}
      {action}
    </>
  )
}
