/**
 * GH-11 / M4: Swagger documentation of responses. Every error the API sends has the same
 * shape ({ statusCode, code, message, ... }); `ApiErrors` lists the codes an endpoint can return.
 */
import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, ApiResponse } from '@nestjs/swagger';

export class ErrorDto {
  @ApiProperty({ example: 401 }) statusCode!: number;
  @ApiProperty({ example: 'INVALID_CREDENTIALS', description: 'Stable code for the frontend to switch on' }) code!: string;
  @ApiProperty({ example: 'Email or password is incorrect.', description: 'Plain-language message that can be shown as is' }) message!: string;
}

const DESCRIPTIONS: Record<string, string> = {
  INVALID_CREDENTIALS: 'Wrong password (never says whether the email exists)',
  ACCOUNT_LOCKED: 'Locked after too many failures; `retryAfter` says until when',
  TOO_MANY_ATTEMPTS: 'Too many checks already in flight; try again in a moment',
  BUSY: 'Sign-in is overloaded; `retryAfterSeconds`',
  OTP_INVALID: 'Wrong emailed code; `triesLeft` says how many tries the code has left',
  OTP_EXPIRED: 'No live code (expired, replaced or used); ask for a new one',
  OTP_COOLDOWN: 'A code was just sent; `retryAfterSeconds`',
  OTP_LIMIT: 'Too many codes sent for this session; start again later',
  STEP_UP_REQUIRED: 'Do an emailed-code check (POST /account/step-up/send, then /verify) and retry',
  NOT_SIGNED_IN: 'No valid session',
  SESSION_STAGE: 'The session is at the wrong stage for this step',
  CSRF: 'Missing or wrong x-csrf-token header',
  FORBIDDEN: 'Admins only',
  EMAIL_DOMAIN: 'Not an allowed work email domain',
  LINK_INVALID: 'Emailed link is wrong or already used',
  LINK_EXPIRED: 'Emailed link has expired',
  LINK_USED: 'Emailed link was already used',
  KDF_PARAMS: 'Argon2id settings below the agreed minimum',
  BAD_PROOF: 'Password proof is not 32 bytes',
  ACCOUNT_EXISTS: 'Account already set up',
  COMPANY_COPY_REQUIRED: 'wrappedKeyCompany is required',
  NOT_FOUND: 'Not found (or not yours)',
  VAULT_CONFLICT: 'Changed on another device first; `current` holds the latest version',
  VAULT_FULL: 'Vault quota reached',
  RECOVERY_EXPIRED: 'Recovery request expired or not valid',
  NOT_APPROVED: 'Full recovery not approved yet',
  BAD_PUBLIC_KEY: 'One-off key must be RSA 2048+ SPKI',
  RECOVERY_SERVICE_UNAVAILABLE: 'Recovery-key service not reachable or not set up',
  SELF_APPROVAL: 'Admins cannot decide their own recovery',
  ALREADY_DECIDED: 'Request already approved or rejected',
  NO_COMPANY_KEY: 'Account has no company recovery copy',
  SELF_CHANGE: 'Admins cannot disable or re-role themselves',
  NOTHING_TO_CHANGE: 'No fields to change',
  UNSUPPORTED_MEDIA_TYPE: 'Send application/json',
};

const STATUS: Record<string, number> = {
  INVALID_CREDENTIALS: 401, ACCOUNT_LOCKED: 423, TOO_MANY_ATTEMPTS: 429, BUSY: 503, OTP_INVALID: 401, OTP_EXPIRED: 410,
  OTP_COOLDOWN: 429, OTP_LIMIT: 429,
  STEP_UP_REQUIRED: 403, NOT_SIGNED_IN: 401, SESSION_STAGE: 401, CSRF: 403, FORBIDDEN: 403, EMAIL_DOMAIN: 400, LINK_INVALID: 400,
  LINK_EXPIRED: 410, LINK_USED: 410, KDF_PARAMS: 400, BAD_PROOF: 400, ACCOUNT_EXISTS: 409, COMPANY_COPY_REQUIRED: 400,
  NOT_FOUND: 404, VAULT_CONFLICT: 409, VAULT_FULL: 413, RECOVERY_EXPIRED: 410,
  NOT_APPROVED: 409, BAD_PUBLIC_KEY: 400, RECOVERY_SERVICE_UNAVAILABLE: 503, SELF_APPROVAL: 403, ALREADY_DECIDED: 409,
  NO_COMPANY_KEY: 409, SELF_CHANGE: 403, NOTHING_TO_CHANGE: 400, UNSUPPORTED_MEDIA_TYPE: 415,
};

/** Documents the error codes an endpoint can return, grouped by HTTP status. */
export function ApiErrors(...codes: string[]) {
  const byStatus = new Map<number, string[]>();
  for (const code of codes) {
    const status = STATUS[code];
    if (!status) throw new Error(`ApiErrors: unknown code ${code}`);
    byStatus.set(status, [...(byStatus.get(status) ?? []), code]);
  }
  return applyDecorators(
    ...[...byStatus.entries()].map(([status, list]) =>
      ApiResponse({ status, type: ErrorDto, description: list.map((c) => `\`${c}\`: ${DESCRIPTIONS[c]}`).join('<br>') }),
    ),
  );
}
