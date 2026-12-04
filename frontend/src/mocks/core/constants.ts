/** Limits and timings the mock shares with the backend, and its error type. */
export const API = '*/api/v1'
export const STEP_UP_MINUTES = 5
export const FULL_SESSION_HOURS = 12
export const PARTIAL_SESSION_MINUTES = 10
export const EMAIL_LINK_MINUTES = 15
export const FULL_RECOVERY_HOURS = 48
/** Emailed codes (backend OtpService): 6 digits, 10 minutes, 5 wrong tries, 30 s between sends, 5 an hour. */
export const OTP = { minutes: 10, maxTries: 5, resendSeconds: 30, maxSendsPerHour: 5 } as const
export const RECOVERY_LOCKOUT = { maxAttempts: 5, minutes: 15 }
export const KDF_DEFAULTS = {
  algorithm: 'argon2id',
  memoryKiB: 65536,
  iterations: 3,
  parallelism: 1,
} as const
export const VAULT_QUOTA = { maxItems: 5000, maxBytes: 20 * 1024 * 1024 }
export const MOCK_IP = '127.0.0.1'

export class MockError extends Error {
  readonly status: number
  readonly code: string
  readonly extra: Record<string, unknown>
  constructor(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
    super(message)
    this.status = status
    this.code = code
    this.extra = extra
  }
}

export const invalidCredentials = () =>
  new MockError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.')
export const accountLocked = (until: string) =>
  new MockError(423, 'ACCOUNT_LOCKED', 'Too many failed attempts. Try again later.', {
    retryAfter: until,
  })
export const notFound = (message = 'Not found.') => new MockError(404, 'NOT_FOUND', message)
