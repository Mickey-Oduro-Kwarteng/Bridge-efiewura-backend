/**
 * IndexedDB key-value store. Used for one thing: a full recovery waits (hours) for an admin, so the
 * browser must keep its one-off private key until then. IndexedDB can hold a non-extractable
 * CryptoKey, so the key's bytes are never readable, even by this page.
 * Falls back to memory where IndexedDB doesn't exist (tests).
 */
const DB_NAME = 'gatehouse'
const STORE = 'kv'
const memory = new Map<string, unknown>()

function openDb(): Promise<IDBDatabase> | null {
  if (typeof indexedDB === 'undefined') return null
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDb()!
  return new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE))
    req.onsuccess = () => resolve(req.result as T)
    req.onerror = () => reject(req.error)
  }).finally(() => db.close())
}

export const secureStore = {
  async get<T>(key: string): Promise<T | undefined> {
    if (typeof indexedDB === 'undefined') return memory.get(key) as T | undefined
    return run<T | undefined>('readonly', (s) => s.get(key))
  },
  async set(key: string, value: unknown): Promise<void> {
    if (typeof indexedDB === 'undefined') return void memory.set(key, value)
    await run('readwrite', (s) => s.put(value, key))
  },
  async delete(key: string): Promise<void> {
    if (typeof indexedDB === 'undefined') return void memory.delete(key)
    await run('readwrite', (s) => s.delete(key))
  },
}
