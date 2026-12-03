/** Mirrors the backend's PasskeysController (US-04, US-18, US-19). */
import { audit, nowIso, uuid } from '../db'
import {
  assertionLooksValid,
  consumeChallenge,
  credentialIdOf,
  MockError,
  notFound,
  replaceSession,
  route,
  STEP_UP_MINUTES,
  str,
  type Ctx,
} from '../kit'
import { sendAlert } from '../services'
import { envelope, passkeyDto, registrationOptions } from './shared'

/** Registration from a full session needs a Face ID check in the last 5 minutes. */
function assertFreshIfFull({ session }: Ctx) {
  if (session.stage !== 'full') return
  const at = session.stepUpAt ? new Date(session.stepUpAt).getTime() : 0
  if (Date.now() - at > STEP_UP_MINUTES * 60_000) {
    throw new MockError(403, 'STEP_UP_REQUIRED', 'Confirm with Face ID to continue.')
  }
}

const mine = (ctx: Ctx) => {
  const p = ctx.db.passkeys.find((k) => k.id === ctx.params.id && k.userId === ctx.user.id)
  if (!p) throw notFound('Device not found.')
  return p
}

export const passkeyHandlers = [
  route(
    'get',
    '/passkeys',
    ({ db, user }) =>
      db.passkeys
        .filter((p) => p.userId === user.id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map(passkeyDto),
    { session: ['full'] },
  ),

  route(
    'post',
    '/passkeys/register/options',
    (ctx) => {
      str(ctx.body, 'deviceName', { max: 60 })
      assertFreshIfFull(ctx)
      const existing = ctx.db.passkeys.filter((p) => p.userId === ctx.user.id)
      return registrationOptions(ctx.db, ctx.origin, ctx.user, existing, ctx.session.id)
    },
    { session: ['enrol', 'full'] },
  ),

  route(
    'post',
    '/passkeys/register/verify',
    (ctx) => {
      const { db, body, user, session } = ctx
      const deviceName = str(body, 'deviceName', { max: 60 }).trim()
      const wrappedKeyPasskey = envelope(body, 'wrappedKeyPasskey')
      assertFreshIfFull(ctx)
      const challenge = consumeChallenge(db, body.response, 'register')
      const credentialId = credentialIdOf(body.response)
      if (
        !challenge ||
        challenge.userId !== user.id ||
        challenge.sessionId !== session.id ||
        !credentialId ||
        !assertionLooksValid(body.response)
      ) {
        throw new MockError(400, 'PASSKEY_FAILED', 'Face ID check failed. Try again.')
      }
      if (db.passkeys.some((p) => p.credentialId === credentialId)) {
        throw new MockError(409, 'PASSKEY_EXISTS', 'This passkey is already registered.')
      }
      const hadDevices = db.passkeys.filter((p) => p.userId === user.id).length
      const transports =
        (body.response as { response?: { transports?: string[] } }).response?.transports ?? []
      const passkey = {
        id: uuid(),
        userId: user.id,
        credentialId,
        transports,
        deviceName,
        wrappedKeyPasskey,
        createdAt: nowIso(),
        lastUsedAt: nowIso(),
      }
      db.passkeys.push(passkey)
      audit(db, 'passkey.registered', { userId: user.id, detail: { device: deviceName } })
      if (hadDevices > 0) sendAlert(db, ctx.origin, user, 'new_device', { device: deviceName })

      let csrfToken = session.csrfToken
      if (session.stage === 'enrol') {
        user.enrolled = true
        user.lastLoginAt = nowIso()
        csrfToken = replaceSession(ctx, 'full', { stepUp: true }).csrfToken
      }
      return { csrfToken, passkey: passkeyDto(passkey) }
    },
    { session: ['enrol', 'full'], status: 201 },
  ),

  route(
    'patch',
    '/passkeys/:id',
    (ctx) => {
      const passkey = mine(ctx)
      passkey.deviceName = str(ctx.body, 'deviceName', { max: 60 }).trim()
      audit(ctx.db, 'passkey.renamed', {
        userId: ctx.user.id,
        detail: { device: passkey.deviceName },
      })
      return passkeyDto(passkey)
    },
    { session: ['full'] },
  ),

  route(
    'delete',
    '/passkeys/:id',
    (ctx) => {
      const { db, user } = ctx
      const target = mine(ctx)
      if (db.passkeys.filter((p) => p.userId === user.id).length <= 1) {
        throw new MockError(
          409,
          'LAST_DEVICE',
          'You must keep at least one device. Add another before removing this one.',
        )
      }
      db.passkeys = db.passkeys.filter((p) => p.id !== target.id)
      audit(db, 'passkey.removed', { userId: user.id, detail: { device: target.deviceName } })
      sendAlert(db, ctx.origin, user, 'device_removed', { device: target.deviceName })
      return { removed: passkeyDto(target) }
    },
    { session: ['full'], stepUp: true },
  ),
]
