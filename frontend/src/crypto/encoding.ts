/** Byte <-> text helpers. Work in the browser and in Node 20+ (tests). */

export type Bytes = Uint8Array<ArrayBuffer>

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

export const utf8 = {
  encode: (s: string): Bytes => textEncoder.encode(s) as Bytes,
  decode: (b: Uint8Array): string => textDecoder.decode(b),
}

export const b64 = {
  encode(bytes: ArrayBuffer | Uint8Array): string {
    const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
    let s = ''
    for (let i = 0; i < view.length; i++) s += String.fromCharCode(view[i])
    return btoa(s)
  },
  decode(str: string): Bytes {
    const s = atob(str)
    const out = new Uint8Array(s.length)
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
    return out
  },
}

export const b64url = {
  encode: (bytes: ArrayBuffer | Uint8Array): string =>
    b64.encode(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  decode: (str: string): Bytes =>
    b64.decode(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)),
}

export const randomBytes = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n))

/** Overwrites a key buffer when it's no longer needed (best effort; JS can't guarantee it). */
export function wipe(bytes: Uint8Array | null | undefined) {
  bytes?.fill(0)
}
