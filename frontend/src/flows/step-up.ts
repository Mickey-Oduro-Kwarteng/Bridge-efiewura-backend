/**
 * Emailed-code step-up (SR-09). Signing in (or signing up) counts as a check for 5 minutes.
 * After that, sensitive actions (change the master password, every admin change, approving a
 * recovery) answer 403 STEP_UP_REQUIRED: email a code, check it, and try again.
 *
 * `withStepUp(action)` does all of that. The UI registers a handler that shows the
 * "Confirm it's you" dialog: it sends the code, asks for it, and resolves once it's checked.
 */
import { api } from '@/api/endpoints'
import { isApiError } from '@/api/errors'
import type { OtpSent } from '@/api/types'

/** The person chose "Not now": the action is abandoned quietly. */
export class StepUpCancelledError extends Error {
  constructor() {
    super('Cancelled.')
    this.name = 'StepUpCancelledError'
  }
}

/** What the dialog needs: email a code, then check it. */
export type StepUpCheck = {
  send(): Promise<OtpSent>
  verify(code: string): Promise<void>
}

export const stepUpCheck: StepUpCheck = {
  send: () => api.account.stepUpSend(),
  verify: async (code) => {
    await api.account.stepUpVerify(code.trim())
  },
}

/** Resolves when the check passed; rejects (StepUpCancelledError) to abandon the action. */
type StepUpHandler = (check: StepUpCheck) => Promise<void>
const noHandler: StepUpHandler = () => Promise.reject(new StepUpCancelledError())
let handler: StepUpHandler = noHandler

/** The UI calls this once, to ask for the code. `null` puts the default back (cancel). */
export function setStepUpHandler(h: StepUpHandler | null) {
  handler = h ?? noHandler
}

export async function withStepUp<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action()
  } catch (e) {
    if (!isApiError(e, 'STEP_UP_REQUIRED')) throw e
    await handler(stepUpCheck)
    return action()
  }
}
