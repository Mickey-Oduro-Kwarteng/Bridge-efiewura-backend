/** WebAuthn, mock verification: challenges are single use; signatures are not checked. */
import { b64url, utf8 } from '@/crypto/encoding'
import { MOCK_SIGNATURE } from '@/passkey/mock'
import { isPast, minutesFromNow, type MChallenge, type MockDb } from '../db'
import { randomToken } from './random'

export function storeChallenge(
  db: MockDb,
  purpose: MChallenge['purpose'],
  opts: { userId?: string; sessionId?: string } = {},
) {
  const challenge = randomToken()
  db.challenges.push({
    challenge,
    purpose,
    userId: opts.userId ?? null,
    sessionId: opts.sessionId ?? null,
    expiresAt: minutesFromNow(5),
  })
  return challenge
}

/** Reads the challenge from clientDataJSON and uses it up (single use), like WebAuthnService.consume. */
export function consumeChallenge(
  db: MockDb,
  response: unknown,
  purpose: MChallenge['purpose'],
): MChallenge | null {
  const r = response as { response?: { clientDataJSON?: unknown } } | undefined
  const cdj = r?.response?.clientDataJSON
  if (typeof cdj !== 'string') return null
  let challenge: unknown
  try {
    challenge = JSON.parse(utf8.decode(b64url.decode(cdj))).challenge
  } catch {
    return null
  }
  const row = db.challenges.find((c) => c.challenge === challenge && c.purpose === purpose)
  if (!row) return null
  db.challenges = db.challenges.filter((c) => c !== row)
  return isPast(row.expiresAt) ? null : row
}

/** The mock can't check signatures. It accepts any response unless the mock prompt chose "fail". */
export function assertionLooksValid(response: unknown): boolean {
  const r = response as { response?: { signature?: unknown; attestationObject?: unknown } }
  const sig = r?.response?.signature ?? r?.response?.attestationObject
  return typeof sig === 'string' && sig !== MOCK_SIGNATURE.fail
}

export const credentialIdOf = (response: unknown) => {
  const id = (response as { id?: unknown })?.id
  return typeof id === 'string' ? id : null
}
