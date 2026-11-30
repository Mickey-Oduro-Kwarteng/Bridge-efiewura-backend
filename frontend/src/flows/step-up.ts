/**
 * Face ID step-up (SR-09). Signing in counts as a check for 5 minutes. After that, sensitive
 * actions (remove a device, change the master password, every admin change, approving a
 * recovery) answer 403 STEP_UP_REQUIRED: do a Face ID check and try again.
 *
 * `withStepUp(action)` does all of that. The UI can register a handler that first shows a
 * "Confirm it's you" dialog; without one, the Face ID prompt appears straight away.
 */
import { api } from '@/api/endpoints'
import { isApiError } from '@/api/errors'
import { getAuthenticator } from '@/passkey'

/** One Face ID check. Throws PasskeyCancelledError if the person cancels. */
export async function stepUp(): Promise<void> {
  const options = await api.account.stepUpOptions()
  const authenticator = await getAuthenticator()
  const { response } = await authenticator.authenticate(options)
  await api.account.stepUpVerify(response)
}

/** Resolves when the check is done; rejects (e.g. PasskeyCancelledError) to abandon the action. */
type StepUpHandler = (run: () => Promise<void>) => Promise<void>
let handler: StepUpHandler = (run) => run()

/** The UI calls this once to show its own dialog before the Face ID prompt. */
export function setStepUpHandler(h: StepUpHandler) {
  handler = h
}

export async function withStepUp<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action()
  } catch (e) {
    if (!isApiError(e, 'STEP_UP_REQUIRED')) throw e
    await handler(stepUp)
    return action()
  }
}
