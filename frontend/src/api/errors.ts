/**
 * Every API error has `{ statusCode, code, message }`. Switch on `code`, never on `message`.
 * The server's messages are written for people and can be shown as they are.
 */
export const API_ERROR_CODES = [
  // sign-in, sessions
  'INVALID_CREDENTIALS',
  'ACCOUNT_LOCKED', // `retryAfter` (ISO date)
  'TOO_MANY_ATTEMPTS',
  'BUSY', // `retryAfterSeconds`
  'STEP_UP_REQUIRED',
  // emailed codes (sign-in step 2 and step-up)
  'OTP_INVALID', // `triesLeft`
  'OTP_EXPIRED', // 410: expired, replaced or used: ask for a new one
  'OTP_COOLDOWN', // `retryAfterSeconds`
  'OTP_LIMIT', // too many codes sent: start again later
  'NOT_SIGNED_IN',
  'SESSION_STAGE',
  'CSRF',
  'FORBIDDEN',
  // sign-up and links
  'EMAIL_DOMAIN',
  'LINK_INVALID',
  'LINK_EXPIRED', // sign-up adds `email`
  'LINK_USED',
  'ACCOUNT_EXISTS',
  'KDF_PARAMS',
  'BAD_PROOF',
  'COMPANY_COPY_REQUIRED',
  // vault
  'NOT_FOUND',
  'VAULT_CONFLICT', // `current` holds the latest version of the item
  'VAULT_FULL', // `maxItems`, `maxBytes`
  // recovery
  'RECOVERY_EXPIRED',
  'NOT_APPROVED',
  'BAD_PUBLIC_KEY',
  'RECOVERY_SERVICE_UNAVAILABLE',
  // admin
  'SELF_CHANGE',
  'NOTHING_TO_CHANGE',
  'SELF_APPROVAL',
  'ALREADY_DECIDED',
  'NO_COMPANY_KEY',
  // transport
  'UNSUPPORTED_MEDIA_TYPE',
  'VALIDATION',
  'RATE_LIMITED',
  // made in the browser, never sent by the server
  'NETWORK',
  'UNKNOWN',
] as const

export type ApiErrorCode = (typeof API_ERROR_CODES)[number]

/** Messages for errors the server didn't explain (no body, network down, rate limit). */
const FALLBACK_MESSAGES: Partial<Record<ApiErrorCode, string>> = {
  NETWORK: "Can't reach Efiewura. Check your connection and try again.",
  UNKNOWN: 'Something went wrong. Try again.',
  RATE_LIMITED: 'Too many requests. Wait a moment and try again.',
  VALIDATION: 'Some details are not valid. Check them and try again.',
}

export class ApiError extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  /** The whole error body, for extras like `retryAfter`, `current` or `email`. */
  readonly data: Record<string, unknown>

  constructor(status: number, code: string, message: string, data: Record<string, unknown> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = (API_ERROR_CODES as readonly string[]).includes(code)
      ? (code as ApiErrorCode)
      : 'UNKNOWN'
    this.data = data
  }

  /** Builds an ApiError from a response status and (possibly empty) JSON body. */
  static from(status: number, body: unknown): ApiError {
    const data = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
    let code = typeof data.code === 'string' ? data.code : ''
    if (!code) {
      // Nest's own errors (validation, throttling) have no `code`.
      if (status === 400) code = 'VALIDATION'
      else if (status === 429) code = 'RATE_LIMITED'
      else if (status === 415) code = 'UNSUPPORTED_MEDIA_TYPE'
      else code = 'UNKNOWN'
    }
    const serverMessage = Array.isArray(data.message) ? data.message.join(' ') : data.message
    const message =
      (typeof serverMessage === 'string' && serverMessage) ||
      FALLBACK_MESSAGES[code as ApiErrorCode] ||
      FALLBACK_MESSAGES.UNKNOWN!
    return new ApiError(status, code, message, data)
  }

  static network(cause: unknown): ApiError {
    const err = new ApiError(0, 'NETWORK', FALLBACK_MESSAGES.NETWORK!)
    ;(err as { cause?: unknown }).cause = cause
    return err
  }

  /** For ACCOUNT_LOCKED: when sign-in opens again. */
  get retryAfter(): Date | null {
    const v = this.data.retryAfter
    return typeof v === 'string' ? new Date(v) : null
  }

  /** For OTP_COOLDOWN and BUSY: seconds to wait. */
  get retryAfterSeconds(): number | null {
    const v = this.data.retryAfterSeconds
    return typeof v === 'number' ? v : null
  }

  /** For OTP_INVALID: wrong tries left before the code stops working. */
  get triesLeft(): number | null {
    const v = this.data.triesLeft
    return typeof v === 'number' ? v : null
  }
}

export const isApiError = (e: unknown, code?: ApiErrorCode): e is ApiError =>
  e instanceof ApiError && (code === undefined || e.code === code)
