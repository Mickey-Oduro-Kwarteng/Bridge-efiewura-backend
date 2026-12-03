/**
 * A pretend authenticator for development: no prompts, works in any browser.
 *
 * It behaves like a real one where it matters: credentials persist (localStorage), each has a
 * stable PRF secret (so Face ID recovery works), and responses carry the server's challenge in
 * clientDataJSON, so the mock API checks them the same way the real API does.
 *
 * The UI can show a fake Face ID sheet by calling `setMockPasskeyPrompt`. Without one, every
 * request is approved after a short delay.
 */
import type { AuthenticationOptions, RegistrationOptions } from '@/api/types'
import { b64, b64url, randomBytes, utf8 } from '@/crypto/encoding'
import { passkeyWrapKey, prfSalt } from '@/crypto/gatehouse'
import { localStore } from '@/lib/local-store'
import { PasskeyCancelledError, PasskeyUnavailableError, type PasskeyAuthenticator } from './types'

const STORE_KEY = 'gh-mock:authenticator'

/** What the mock "device" remembers about each passkey. */
export type MockCredential = {
  id: string // base64url
  userHandle: string // base64url, from options.user.id
  userName: string
  displayName: string
  rpId: string
  prfSecret: string // base64
  createdAt: string
}

/** Signatures the mock API understands. Anything else (a real passkey) is accepted if the credential is known. */
export const MOCK_SIGNATURE = {
  ok: b64url.encode(utf8.encode('mock-ok')),
  fail: b64url.encode(utf8.encode('mock-fail')),
}

export type MockPromptRequest =
  | { kind: 'register'; userName: string; rpId: string }
  | { kind: 'authenticate'; rpId: string; credentials: MockCredential[] }

/** 'allow' picks the first matching credential; return a credential id to choose one. */
export type MockPromptAnswer = 'allow' | 'cancel' | 'fail' | { credentialId: string }

let prompt: (req: MockPromptRequest) => Promise<MockPromptAnswer> = () =>
  new Promise((resolve) => setTimeout(() => resolve('allow'), 250))

/** Lets the UI show a fake Face ID sheet (approve / cancel / fail) in mock mode. */
export function setMockPasskeyPrompt(fn: (req: MockPromptRequest) => Promise<MockPromptAnswer>) {
  prompt = fn
}

export const mockCredentials = {
  all: (): MockCredential[] => localStore.read<MockCredential[]>(STORE_KEY) ?? [],
  add(cred: MockCredential) {
    localStore.write(STORE_KEY, [...mockCredentials.all().filter((c) => c.id !== cred.id), cred])
  },
  clear: () => localStore.remove(STORE_KEY),
}

/** PRF stand-in: a stable 32-byte output per credential and salt. */
async function prfOutput(cred: MockCredential): Promise<Uint8Array<ArrayBuffer>> {
  const salt = await prfSalt()
  const secret = b64.decode(cred.prfSecret)
  const input = new Uint8Array(secret.length + salt.length)
  input.set(secret)
  input.set(salt, secret.length)
  return new Uint8Array(await crypto.subtle.digest('SHA-256', input))
}

/** Makes a credential without a prompt. Used to seed the mock database. */
export function createMockCredential(
  user: { id: string; name: string; displayName: string },
  rpId = 'localhost',
): MockCredential {
  return {
    id: b64url.encode(randomBytes(16)),
    userHandle: b64url.encode(utf8.encode(user.id)),
    userName: user.name,
    displayName: user.displayName,
    rpId,
    prfSecret: b64.encode(randomBytes(32)),
    createdAt: new Date().toISOString(),
  }
}

/** The vault-key backup key a credential would give. Used to seed the mock database. */
export const mockBackupKey = async (cred: MockCredential) => passkeyWrapKey(await prfOutput(cred))

const origin = () => (typeof location !== 'undefined' ? location.origin : 'http://localhost')
const clientData = (type: string, challenge: string) =>
  b64url.encode(
    utf8.encode(JSON.stringify({ type, challenge, origin: origin(), crossOrigin: false })),
  )

export const mockAuthenticator: PasskeyAuthenticator = {
  kind: 'mock',

  isSupported: () => true,

  async register(options: RegistrationOptions) {
    const rpId = options.rp.id ?? 'localhost'
    const answer = await prompt({ kind: 'register', userName: options.user.name, rpId })
    if (answer === 'cancel') throw new PasskeyCancelledError()
    // A phone or security key is another device: it isn't this one's list, and lives elsewhere.
    const otherDevice = options.hints?.some((h) => h === 'hybrid' || h === 'security-key') ?? false
    const excluded = new Set((options.excludeCredentials ?? []).map((c) => c.id))
    const known = mockCredentials.all().find((c) => excluded.has(c.id))
    if (known && !otherDevice)
      throw new PasskeyUnavailableError('This device is already registered.')

    const cred: MockCredential = {
      id: b64url.encode(randomBytes(16)),
      userHandle: options.user.id,
      userName: options.user.name,
      displayName: options.user.displayName,
      rpId,
      prfSecret: b64.encode(randomBytes(32)),
      createdAt: new Date().toISOString(),
    }
    if (answer !== 'fail' && !otherDevice) mockCredentials.add(cred)
    return {
      response: {
        id: cred.id,
        rawId: cred.id,
        type: 'public-key',
        authenticatorAttachment: otherDevice ? 'cross-platform' : 'platform',
        clientExtensionResults: {},
        response: {
          clientDataJSON: clientData('webauthn.create', options.challenge),
          attestationObject: answer === 'fail' ? MOCK_SIGNATURE.fail : MOCK_SIGNATURE.ok,
          transports: ['internal', 'hybrid'],
        },
      },
      backupKey: await passkeyWrapKey(await prfOutput(cred)),
    }
  },

  async authenticate(options: AuthenticationOptions, opts = {}) {
    const rpId = options.rpId ?? 'localhost'
    const allowed = new Set((options.allowCredentials ?? []).map((c) => c.id))
    // No allowCredentials = "discoverable" (Face ID recovery): any passkey on this device.
    const candidates = mockCredentials
      .all()
      .filter((c) => c.rpId === rpId && (allowed.size === 0 || allowed.has(c.id)))
    const answer = await prompt({ kind: 'authenticate', rpId, credentials: candidates })
    if (answer === 'cancel') throw new PasskeyCancelledError()
    const cred =
      typeof answer === 'object'
        ? candidates.find((c) => c.id === answer.credentialId)
        : candidates[candidates.length - 1]
    if (!cred) {
      throw new PasskeyUnavailableError(
        'No passkey for this account on this device (mock). Sign up again, or reset the mock data.',
      )
    }
    return {
      response: {
        id: cred.id,
        rawId: cred.id,
        type: 'public-key',
        authenticatorAttachment: 'platform',
        clientExtensionResults: {},
        response: {
          clientDataJSON: clientData('webauthn.get', options.challenge),
          authenticatorData: b64url.encode(utf8.encode('mock-authenticator-data')),
          signature: answer === 'fail' ? MOCK_SIGNATURE.fail : MOCK_SIGNATURE.ok,
          userHandle: cred.userHandle,
        },
      },
      backupKey: opts.withBackupKey ? await passkeyWrapKey(await prfOutput(cred)) : null,
    }
  },
}
