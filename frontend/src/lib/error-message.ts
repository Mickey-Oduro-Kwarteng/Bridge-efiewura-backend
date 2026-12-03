/** A sentence to show a person for any thrown error. ApiError messages are already written for people. */
import { ApiError } from '@/api/errors'
import { PasskeyCancelledError, PasskeyUnavailableError } from '@/passkey/types'

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message
  if (e instanceof PasskeyCancelledError)
    return 'Face ID was cancelled. Try again when you’re ready.'
  if (e instanceof PasskeyUnavailableError) return e.message
  return 'Something went wrong. Try again.'
}
