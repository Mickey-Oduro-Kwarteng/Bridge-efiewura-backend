/**
 * One toast at a time, from anywhere (no React needed): toast.show('Saved').
 * A toast with `countdown` shows a ring and "clears in Ns" (the clipboard).
 */
import { createStore } from '@/lib/store'

export type Toast = {
  id: number
  message: string
  tone: 'default' | 'error'
  /** Seconds until the clipboard clears; shows the ring. */
  countdown?: number
  shownAt: number
}

export const toastStore = createStore<{ current: Toast | null }>({ current: null })

const VISIBLE_MS = 4_000
let nextId = 1
let hideTimer: ReturnType<typeof setTimeout> | undefined

export const toast = {
  show(
    message: string,
    opts: { tone?: Toast['tone']; countdown?: number; durationMs?: number } = {},
  ) {
    const t: Toast = {
      id: nextId++,
      message,
      tone: opts.tone ?? 'default',
      countdown: opts.countdown,
      shownAt: Date.now(),
    }
    toastStore.set({ current: t })
    clearTimeout(hideTimer)
    hideTimer = setTimeout(() => toast.dismiss(t.id), opts.durationMs ?? VISIBLE_MS)
    return t.id
  },
  error(message: string) {
    return toast.show(message, { tone: 'error', durationMs: 6_000 })
  },
  /** Hides the toast (only if it's still the given one). */
  dismiss(id?: number) {
    const current = toastStore.get().current
    if (current && (id === undefined || current.id === id)) toastStore.set({ current: null })
  },
}
