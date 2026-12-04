/**
 * "Confirm it's you": shown when a sensitive action needs a fresh emailed-code check (SR-09).
 * flows/step-up.ts calls the handler registered here; the action carries on once the code is
 * accepted, or is abandoned (StepUpCancelledError) if the person chooses "Not now".
 */
import { useEffect, useState } from 'react'
import { setStepUpHandler, StepUpCancelledError, type StepUpCheck } from '@/flows/step-up'
import { StepUpDialog } from './StepUpDialog'

type Pending = { check: StepUpCheck; resolve: () => void; reject: (e: unknown) => void }

export function StepUpHost() {
  const [pending, setPending] = useState<Pending | null>(null)

  useEffect(() => {
    setStepUpHandler(
      (check) => new Promise<void>((resolve, reject) => setPending({ check, resolve, reject })),
    )
    return () => setStepUpHandler(null)
  }, [])

  if (!pending) return null
  return (
    <StepUpDialog
      check={pending.check}
      onDone={() => {
        pending.resolve()
        setPending(null)
      }}
      onCancel={(reason) => {
        pending.reject(reason ?? new StepUpCancelledError())
        setPending(null)
      }}
    />
  )
}
