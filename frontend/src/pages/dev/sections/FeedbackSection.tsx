import { useState } from 'react'
import { Copy, ShieldAlert, Trash2 } from 'lucide-react'
import { ApiError } from '@/api/errors'
import { copyToClipboard } from '@/features/clipboard/copy'
import { StepUpCancelledError, withStepUp } from '@/flows/step-up'
import { errorMessage } from '@/lib/error-message'
import { useSession } from '@/session/hooks'
import { Button, ConfirmDialog, ErrorState, LoadingState, Notice, toast } from '@/ui'
import { Row, Section } from '../Section'

/** Runs a pretend sensitive action through the real step-up: the server asks for a code once. */
async function sensitiveDemo() {
  let asked = false
  await withStepUp(async () => {
    if (!asked) {
      asked = true
      throw new ApiError(403, 'STEP_UP_REQUIRED', 'Confirm with the code we email you to continue.')
    }
  })
}

export function FeedbackSection() {
  const { status } = useSession()
  const [confirming, setConfirming] = useState(false)

  async function stepUpDemo() {
    try {
      await sensitiveDemo()
      toast.show('Confirmed. The change would go ahead now.')
    } catch (e) {
      if (!(e instanceof StepUpCancelledError)) toast.error(errorMessage(e))
    }
  }

  return (
    <Section title="Feedback" note="Toasts, dialogs, notices, and loading and error states.">
      <Row>
        <Button variant="secondary" onClick={() => copyToClipboard('Hk8&wN3@cY6!pE1s', 'Password')}>
          <Copy /> Copy a password (clears)
        </Button>
        <Button variant="secondary" onClick={() => toast.show('Changes saved')}>
          Plain toast
        </Button>
        <Button
          variant="secondary"
          onClick={() => toast.error("Couldn't save. Check your connection.")}
        >
          Error toast
        </Button>
      </Row>
      <Row>
        <Button variant="danger" onClick={() => setConfirming(true)}>
          <Trash2 /> Delete for good…
        </Button>
        <Button variant="secondary" onClick={stepUpDemo} disabled={status !== 'unlocked'}>
          <ShieldAlert /> Confirm it's you
        </Button>
        {status !== 'unlocked' && (
          <span className="text-muted text-[12.5px]">
            Sign in above to try the emailed-code check.
          </span>
        )}
      </Row>
      <div className="grid gap-2.5">
        <Notice>Your master password never leaves this device.</Notice>
        <Notice tone="ok" title="Email sent">
          Check your inbox for a link. It works for 30 minutes.
        </Notice>
        <Notice tone="warn">
          This password is easy to guess. Change it on the website first, then here.
        </Notice>
        <Notice tone="bad" title="You were signed out">
          You were inactive for 10 minutes, so the vault locked.
        </Notice>
      </div>
      <div className="rounded-tile border-line grid gap-4 border md:grid-cols-2">
        <LoadingState label="Opening your vault…" />
        <ErrorState onRetry={() => toast.show('Retrying…')} />
      </div>
      <ConfirmDialog
        open={confirming}
        tone="danger"
        title="Delete GitHub for good?"
        description="It will be removed from every device straight away. This can't be undone."
        confirmLabel="Delete for good"
        onConfirm={() => {
          setConfirming(false)
          toast.show('Deleted for good')
        }}
        onCancel={() => setConfirming(false)}
      />
    </Section>
  )
}
