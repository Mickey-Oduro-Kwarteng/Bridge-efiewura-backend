import { b64url } from '@/crypto/encoding'

/** 32 random bytes, base64url: session tokens, CSRF tokens, challenges. */
export function randomToken() {
  return b64url.encode(crypto.getRandomValues(new Uint8Array(32)))
}
