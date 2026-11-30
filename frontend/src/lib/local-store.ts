/**
 * JSON in localStorage, or in memory where there is none (tests).
 * DEV/MOCK USE ONLY. Never put real secrets here.
 */
const memory = new Map<string, string>()

const backend = {
  get: (k: string) =>
    typeof localStorage !== 'undefined' ? localStorage.getItem(k) : (memory.get(k) ?? null),
  set: (k: string, v: string) =>
    typeof localStorage !== 'undefined' ? localStorage.setItem(k, v) : void memory.set(k, v),
  remove: (k: string) =>
    typeof localStorage !== 'undefined' ? localStorage.removeItem(k) : void memory.delete(k),
}

export const localStore = {
  read<T>(key: string): T | null {
    const raw = backend.get(key)
    if (!raw) return null
    try {
      return JSON.parse(raw) as T
    } catch {
      return null
    }
  },
  write(key: string, value: unknown) {
    backend.set(key, JSON.stringify(value))
  },
  remove(key: string) {
    backend.remove(key)
  },
}
