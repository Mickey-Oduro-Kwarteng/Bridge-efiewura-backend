import { KDF_DEFAULTS, route, VAULT_QUOTA } from '../kit'
import { rpIdFor } from './shared'

const STARTED = new Date().toISOString()

export const systemHandlers = [
  route('get', '/health/live', () => ({ status: 'ok', version: 'mock', startedAt: STARTED })),
  route('get', '/health/ready', () => ({
    status: 'ok',
    info: { db: { status: 'up' } },
    error: {},
    details: { db: { status: 'up' } },
  })),
  route('get', '/health', () => ({
    status: 'ok',
    info: { db: { status: 'up' } },
    error: {},
    details: { db: { status: 'up' } },
  })),

  route('get', '/config', ({ db, origin }) => ({
    allowedEmailDomains: db.settings.allowedEmailDomains,
    kdfDefaults: KDF_DEFAULTS,
    rpId: rpIdFor(origin),
    recoveryPublicKey: db.companyKey?.publicKeyPem ?? null,
    idleTimeoutMinutes: db.settings.idleTimeoutMinutes,
    clipboardClearSeconds: 30,
    minPasswordLength: 12,
    vaultMaxItems: VAULT_QUOTA.maxItems,
  })),

  route('get', '/dev/inbox', ({ db }) =>
    [...db.mails]
      .reverse()
      .slice(0, 20)
      .map(({ to, subject, text }) => ({ to, subject, text })),
  ),
]
