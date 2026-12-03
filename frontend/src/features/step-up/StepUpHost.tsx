/**
 * "Confirm it's you": shown when a sensitive action needs a fresh Face ID check (SR-09).
 * flows/step-up.ts calls the handler registered here; the action carries on once the check
 * passes, or is abandoned (PasskeyCancelledError) if the person chooses "Not now".
 */
import { useEffect, useState } from 'react'
import { Fingerprint } from 'lucide-react'
import { setStepUpHandler } from '@/flows/step-up'
import { errorMessage } from '@/lib/error-message'
import { PasskeyCancelledError } from '@/passkey/types'
import { Button, Dialog, Notice, ScanBadge } from '@/ui'

type Pending = { run: () => Promise<void>; resolve: () => void; reject: (e: unknown) => void }

export function StepUpHost() {
  const [pending, setPending] = useState<Pending | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setStepUpHandler(
      (run) =>
        new Promise<void>((resolve, reject) => {
          setError(null)
          setPending({ run, resolve, reject })
        }),
    )
    return () => setStepUpHandler((run) => run())
  }, [])

  async function confirm() {
    if (!pending) return
    setBusy(true)
    setError(null)
    try {
      await pending.run()
      pending.resolve()
      setPending(null)
    } catch (e) {
      setError(errorMessage(e)) // stay open: they can try again or choose "Not now"
    } finally {
      setBusy(false)
    }
  }

  function notNow() {
    pending?.reject(new PasskeyCancelledError())
    setPending(null)
  }

  return (
    <Dialog
      open={!!pending}
      onClose={busy ? undefined : notNow}
      title="Confirm it's you"
      description="This is a sensitive change. Use Face ID, your fingerprint or Windows Hello to continue."
      media={<ScanBadge active={!busy} />}
      actions={
        <>
          <Button size="lg" block loading={busy} onClick={confirm} autoFocus>
            {!busy && <Fingerprint />}
            Use Face ID
          </Button>
          <Button variant="ghost" block onClick={notNow} disabled={busy}>
            Not now
          </Button>
        </>
      }
    >
      {error && (
        <Notice tone="bad" className="mb-4">
          {error}
        </Notice>
      )}
    </Dialog>
  )
}
