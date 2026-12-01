/**
 * Runs an async action from a form or button: tracks "busy" and turns a thrown error into a
 * sentence to show. `describe` can special-case errors (e.g. when a locked account opens again).
 */
import { useCallback, useState } from 'react'
import { errorMessage } from './error-message'

export function useAction<A extends unknown[]>(
  fn: (...args: A) => Promise<void>,
  describe: (e: unknown) => string = errorMessage,
) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [failure, setFailure] = useState<unknown>(null)

  const run = useCallback(
    async (...args: A) => {
      setBusy(true)
      setError(null)
      setFailure(null)
      try {
        await fn(...args)
      } catch (e) {
        setFailure(e)
        setError(describe(e))
      } finally {
        setBusy(false)
      }
    },
    [fn, describe],
  )

  return { run, busy, error, failure, clearError: () => setError(null) }
}
