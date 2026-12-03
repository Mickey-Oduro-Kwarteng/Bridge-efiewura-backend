/**
 * Copy with feedback. Secrets (passwords) are cleared from the clipboard after
 * `clipboardClearSeconds` (GET /config) and the toast counts that down; other text stays.
 */
import { copySecret } from '@/lib/clipboard'
import { sessionStore } from '@/session/session'
import { toast } from '@/ui'

export async function copyToClipboard(
  value: string,
  what: string,
  opts: { secret?: boolean } = {},
) {
  const secret = opts.secret ?? true
  const seconds = sessionStore.get().config?.clipboardClearSeconds ?? 30
  try {
    if (secret) await copySecret(value, seconds)
    else await navigator.clipboard.writeText(value)
    toast.show(`${what} copied`, secret ? { countdown: seconds } : {})
  } catch {
    toast.error(`Couldn't copy. Your browser blocked access to the clipboard.`)
  }
}
