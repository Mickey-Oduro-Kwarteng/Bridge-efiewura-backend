/**
 * Runs an admin change: the step-up dialog appears if the server wants a fresh emailed-code check.
 * "Not now" quietly abandons it; any other failure is a toast. Returns undefined on failure.
 */
import { errorMessage } from '@/lib/error-message'
import { StepUpCancelledError } from '@/flows/step-up'
import { toast } from '@/ui'

export async function act<T>(fn: () => Promise<T>, done?: string): Promise<T | undefined> {
  try {
    const result = await fn()
    if (done) toast.show(done)
    return result
  } catch (e) {
    if (!(e instanceof StepUpCancelledError)) toast.error(errorMessage(e))
    return undefined
  }
}
