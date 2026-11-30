/**
 * Copies a secret and clears it from the clipboard after `clearAfterSeconds`
 * (GET /config `clipboardClearSeconds`, 30 by default), unless something else was copied since.
 */
let clearTimer: ReturnType<typeof setTimeout> | undefined

export async function copySecret(value: string, clearAfterSeconds = 30): Promise<void> {
  await navigator.clipboard.writeText(value)
  clearTimeout(clearTimer)
  clearTimer = setTimeout(async () => {
    try {
      // Reading needs permission in some browsers; if refused, clear anyway.
      const current = await navigator.clipboard.readText().catch(() => value)
      if (current === value) await navigator.clipboard.writeText('')
    } catch {
      /* page not focused: the browser refuses clipboard access. Nothing more we can do. */
    }
  }, clearAfterSeconds * 1000)
}
