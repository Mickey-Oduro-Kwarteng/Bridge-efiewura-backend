/** A sentence to show a person for any thrown error. ApiError messages are already written for people. */
import { ApiError } from '@/api/errors'

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'OTP_INVALID' && e.triesLeft !== null) {
      if (e.triesLeft === 0)
        return 'That code is not right, and it no longer works. Send a new code.'
      return `That code is not right. ${e.triesLeft} ${e.triesLeft === 1 ? 'try' : 'tries'} left.`
    }
    if (e.code === 'OTP_COOLDOWN' && e.retryAfterSeconds !== null)
      return `A code was just sent. You can ask for another in ${e.retryAfterSeconds} seconds.`
    return e.message
  }
  return 'Something went wrong. Try again.'
}
