/**
 * Argon2id(password, salt, kdfParams) -> 32 bytes. Uses a Web Worker in the browser so the page
 * stays responsive; falls back to the main thread where workers don't exist (Node tests).
 */
import type { KdfParams } from '@/api/types'
import type { Argon2Request, Argon2Response } from './argon2.worker'
import type { Bytes } from './encoding'

let worker: Worker | null = null
let nextId = 1
const pending = new Map<number, { resolve: (k: Bytes) => void; reject: (e: Error) => void }>()

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null
  if (!worker) {
    worker = new Worker(new URL('./argon2.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<Argon2Response>) => {
      const { id, key, error } = event.data
      const job = pending.get(id)
      if (!job) return
      pending.delete(id)
      if (key) job.resolve(key as Bytes)
      else job.reject(new Error(error ?? 'Argon2id failed'))
    }
    worker.onerror = (event) => {
      const error = new Error(event.message || 'Argon2id worker failed')
      pending.forEach((job) => job.reject(error))
      pending.clear()
      worker?.terminate()
      worker = null
    }
  }
  return worker
}

export async function argon2id(password: string, salt: Uint8Array, kdf: KdfParams): Promise<Bytes> {
  if (kdf.algorithm !== 'argon2id') throw new Error(`Unsupported KDF: ${kdf.algorithm}`)
  const w = getWorker()
  if (!w) {
    const { argon2id: hash } = await import('hash-wasm')
    return (await hash({
      password,
      salt,
      memorySize: kdf.memoryKiB,
      iterations: kdf.iterations,
      parallelism: kdf.parallelism,
      hashLength: 32,
      outputType: 'binary',
    })) as Bytes
  }
  const id = nextId++
  return new Promise<Bytes>((resolve, reject) => {
    pending.set(id, { resolve, reject })
    w.postMessage({
      id,
      password,
      salt,
      memoryKiB: kdf.memoryKiB,
      iterations: kdf.iterations,
      parallelism: kdf.parallelism,
    } satisfies Argon2Request)
  })
}
