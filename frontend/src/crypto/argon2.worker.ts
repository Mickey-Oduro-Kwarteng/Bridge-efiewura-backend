/**
 * Runs Argon2id off the main thread: with 64 MiB and 3 passes it takes about a second,
 * which would freeze the page. The password only ever exists in this worker and the page.
 */
import { argon2id } from 'hash-wasm'

export type Argon2Request = {
  id: number
  password: string
  salt: Uint8Array
  memoryKiB: number
  iterations: number
  parallelism: number
}
export type Argon2Response = { id: number; key?: Uint8Array; error?: string }

// Typed by hand: the project's lib is DOM, not WebWorker.
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Argon2Request>) => void) | null
  postMessage(message: Argon2Response, transfer?: Transferable[]): void
}

scope.onmessage = async (event) => {
  const { id, password, salt, memoryKiB, iterations, parallelism } = event.data
  try {
    const key = await argon2id({
      password,
      salt,
      memorySize: memoryKiB,
      iterations,
      parallelism,
      hashLength: 32,
      outputType: 'binary',
    })
    scope.postMessage({ id, key }, [key.buffer])
  } catch (e) {
    scope.postMessage({ id, error: e instanceof Error ? e.message : String(e) })
  }
}
