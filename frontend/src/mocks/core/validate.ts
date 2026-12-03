import { MockError } from './constants'

/** Reads a required string from the body, or answers 400 like the backend's ValidationPipe. */
export function str(
  body: Record<string, unknown>,
  key: string,
  opts: { min?: number; max?: number } = {},
): string {
  const v = body[key]
  if (typeof v !== 'string' || v.length < (opts.min ?? 1) || v.length > (opts.max ?? 100_000)) {
    throw new MockError(400, 'VALIDATION', `${key} is missing or not valid.`)
  }
  return v
}

export const normaliseEmail = (email: string) => email.trim().toLowerCase()

export const maskEmail = (email: string) => {
  const [local, domain] = email.split('@')
  return `${local.slice(0, 2)}***@${domain}`
}
