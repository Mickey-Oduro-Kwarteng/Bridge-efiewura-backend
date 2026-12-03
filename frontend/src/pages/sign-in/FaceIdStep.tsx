/**
 * Sign in, step 2 of 2: Face ID / Windows Hello / phone. The browser shows its own prompt.
 * If it's cancelled they can try again without retyping the password (for 5 minutes).
 */
import { Fingerprint, Smartphone } from 'lucide-react'
import type { PasswordStep } from '@/flows/sign-in'
import { AuthPanel } from '@/layouts'
import { useAction } from '@/lib/use-action'
import { Button, buttonClass, Notice, ScanBadge } from '@/ui'
import { signInError, signInExpired } from './messages'

type Props = { step: PasswordStep; onRestart(): void }

export function FaceIdStep({ step, onRestart }: Props) {
  const action = useAction(
    (preferPhone: boolean) => step.completeWithPasskey({ preferPhone }),
    signInError,
  )
  const expired = signInExpired(action.failure)

  return (
    <AuthPanel
      centered
      step={{ current: 2, total: 2, label: 'Face ID' }}
      media={<ScanBadge active={!action.busy} className="mt-3.5" />}
      title="Now confirm it's you"
      lead="Look at your camera, touch the fingerprint reader, or enter your Windows Hello PIN."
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
      {action.error && (
        <Notice tone={expired ? 'warn' : 'bad'} className="mb-3.5">
          {expired ? 'That took too long, so sign-in was cancelled. Start again.' : action.error}
        </Notice>
      )}
      {expired ? (
        <Button size="lg" block onClick={onRestart}>
          Start again
        </Button>
      ) : (
        <div className="grid gap-3.5">
          <Button size="lg" block loading={action.busy} onClick={() => action.run(false)} autoFocus>
            {!action.busy && <Fingerprint />}
            {action.busy ? 'Waiting for Face ID…' : 'Use Face ID'}
          </Button>
          <Button
            variant="secondary"
            size="lg"
            block
            disabled={action.busy}
            onClick={() => action.run(true)}
          >
            <Smartphone />
            Use my phone instead
          </Button>
        </div>
      )}
    </AuthPanel>
  )
}
