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
  PASSKEY_FAILED: 'Face ID check failed',
  RECOVERY_FAILED: 'Face ID recovery check failed',
  STEP_UP_REQUIRED: 'Do a Face ID check (POST /account/step-up/*) and retry',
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
  PASSKEY_EXISTS: 'Passkey already registered',
  LAST_DEVICE: 'Cannot remove the only device',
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
  INVALID_CREDENTIALS: 401, ACCOUNT_LOCKED: 423, TOO_MANY_ATTEMPTS: 429, BUSY: 503, PASSKEY_FAILED: 401, RECOVERY_FAILED: 401,
  STEP_UP_REQUIRED: 403, NOT_SIGNED_IN: 401, SESSION_STAGE: 401, CSRF: 403, FORBIDDEN: 403, EMAIL_DOMAIN: 400, LINK_INVALID: 400,
  LINK_EXPIRED: 410, LINK_USED: 410, KDF_PARAMS: 400, BAD_PROOF: 400, ACCOUNT_EXISTS: 409, COMPANY_COPY_REQUIRED: 400,
  PASSKEY_EXISTS: 409, LAST_DEVICE: 409, NOT_FOUND: 404, VAULT_CONFLICT: 409, VAULT_FULL: 413, RECOVERY_EXPIRED: 410,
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

// ---------- response shapes ----------

export class CsrfDto {
  @ApiProperty({ description: 'Send back in the x-csrf-token header on every changing request' }) csrfToken!: string;
}

export class MessageDto {
  @ApiProperty({ example: "If this email can be used, we've sent a link." }) message!: string;
}

export class KdfParamsOut {
  @ApiProperty({ example: 'argon2id' }) algorithm!: string;
  @ApiProperty({ example: 65536 }) memoryKiB!: number;
  @ApiProperty({ example: 3 }) iterations!: number;
  @ApiProperty({ example: 1 }) parallelism!: number;
}

export class PreloginDto {
  @ApiProperty({ description: 'base64 salt for Argon2id (fake but stable for unknown emails)' }) salt!: string;
  @ApiProperty({ type: KdfParamsOut }) kdfParams!: KdfParamsOut;
}

export class UserBriefDto {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ enum: ['staff', 'admin'] }) role?: string;
}

export class VaultUnlockDto {
  @ApiProperty({ description: 'Vault key encrypted with the password-derived key' }) wrappedKeyPw!: string;
  @ApiProperty() salt!: string;
  @ApiProperty({ type: KdfParamsOut }) kdfParams!: KdfParamsOut;
}

export class SignInDto extends CsrfDto {
  @ApiProperty({ type: UserBriefDto }) user!: UserBriefDto;
  @ApiProperty({ type: VaultUnlockDto }) vault!: VaultUnlockDto;
}

export class NextStepDto extends CsrfDto {
  @ApiProperty({ example: 'passkey', description: "What the browser does next: 'passkey' | 'register_passkey'" }) next!: string;
}

export class SessionInfoDto extends CsrfDto {
  @ApiProperty({ enum: ['partial', 'enrol', 'full'] }) stage!: string;
  @ApiProperty() expiresAt!: Date;
  @ApiProperty({ type: UserBriefDto }) user!: UserBriefDto;
}

export class PasskeyDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: "Ama's iPhone" }) deviceName!: string;
  @ApiProperty() createdAt!: Date;
  @ApiPropertyOptional({ nullable: true }) lastUsedAt!: Date | null;
}

export class PasskeyRegisteredDto extends CsrfDto {
  @ApiProperty({ type: PasskeyDto }) passkey!: PasskeyDto;
}

export class VaultItemDto {
  @ApiProperty() id!: string;
  @ApiPropertyOptional({ nullable: true, description: 'Ciphertext envelope; null for deleted items in a sync list' }) encryptedData!: string | null;
  @ApiProperty({ description: 'Send back on PUT to detect conflicts' }) revision!: number;
  @ApiProperty() deleted!: boolean;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

export class VaultListDto {
  @ApiProperty({ description: 'Current vault revision; pass as ?since= next time to get only changes' }) revision!: number;
  @ApiProperty({ type: [VaultItemDto] }) items!: VaultItemDto[];
}

export class TrashItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() encryptedData!: string;
  @ApiProperty() revision!: number;
  @ApiProperty() deletedAt!: Date;
  @ApiProperty({ description: 'Wiped for good after this date' }) purgeAfter!: Date;
}

export class AccountDto extends UserBriefDto {
  @ApiProperty({ description: 'A company recovery key exists but this vault has no copy yet: send wrappedKeyCompany on the next password change' }) needsCompanyCopy!: boolean;
  @ApiProperty() createdAt!: Date;
  @ApiPropertyOptional({ nullable: true }) lastLoginAt!: Date | null;
  @ApiProperty({ type: [PasskeyDto] }) devices!: PasskeyDto[];
}

export class SessionRowDto {
  @ApiProperty() id!: string;
  @ApiProperty() current!: boolean;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() lastSeenAt!: Date;
  @ApiPropertyOptional({ nullable: true }) ip!: string | null;
  @ApiPropertyOptional({ nullable: true }) userAgent!: string | null;
}

export class ActivityRowDto {
  @ApiProperty({ example: 'signin.completed' }) event!: string;
  @ApiProperty({ example: 'Signed in' }) label!: string;
  @ApiProperty() at!: Date;
  @ApiPropertyOptional({ nullable: true }) ip!: string | null;
  @ApiPropertyOptional({ nullable: true }) device!: string | null;
  @ApiProperty() byAdmin!: boolean;
}

export class ActivityListDto {
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
  @ApiProperty({ type: [ActivityRowDto] }) items!: ActivityRowDto[];
}

export class AdminUserDto {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ['staff', 'admin'] }) role!: string;
  @ApiProperty({ enum: ['active', 'disabled', 'locked'] }) status!: string;
  @ApiProperty() active!: boolean;
  @ApiPropertyOptional({ nullable: true }) lockedUntil!: Date | null;
  @ApiProperty() failedAttempts!: number;
  @ApiProperty({ description: 'Number of registered devices' }) devices!: number;
  @ApiProperty() createdAt!: Date;
  @ApiPropertyOptional({ nullable: true }) lastLoginAt!: Date | null;
  @ApiProperty() activeSessions!: number;
}

export class AdminUserListDto {
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
  @ApiProperty({ type: [AdminUserDto] }) items!: AdminUserDto[];
}

export class AuditRowDto {
  @ApiProperty() id!: string;
  @ApiProperty() event!: string;
  @ApiProperty() createdAt!: Date;
  @ApiPropertyOptional({ nullable: true }) ip!: string | null;
  @ApiPropertyOptional({ nullable: true, type: Object }) detail!: Record<string, unknown> | null;
  @ApiPropertyOptional({ nullable: true }) userId!: string | null;
  @ApiPropertyOptional({ nullable: true }) userEmail!: string | null;
  @ApiPropertyOptional({ nullable: true }) actorId!: string | null;
  @ApiPropertyOptional({ nullable: true }) actorEmail!: string | null;
}

export class AuditListDto {
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
  @ApiProperty({ type: [AuditRowDto] }) items!: AuditRowDto[];
}

export class SettingsOutDto {
  @ApiProperty({ example: ['thebridge.com'] }) allowedEmailDomains!: string[];
  @ApiProperty({ example: 10 }) idleTimeoutMinutes!: number;
  @ApiProperty({ example: 5 }) lockoutMaxAttempts!: number;
  @ApiProperty({ example: 15 }) lockoutMinutes!: number;
}

export class RecoveryVerifiedDto {
  @ApiProperty({ description: 'One-time token for /recovery/complete (10 minutes)' }) recoveryToken!: string;
  @ApiProperty() expiresInMinutes!: number;
  @ApiProperty() email!: string;
  @ApiProperty({ description: "This passkey's backup of the vault key; open it with the passkey's PRF key" }) wrappedKeyPasskey!: string;
  @ApiProperty({ type: KdfParamsOut }) kdfParams!: KdfParamsOut;
}

export class FullRecoveryRequestDto {
  @ApiProperty() requestId!: string;
  @ApiProperty({ description: 'Keep in this browser; used for /status and /complete' }) recoveryToken!: string;
  @ApiProperty({ example: 'pending_approval' }) status!: string;
  @ApiProperty() expiresAt!: Date;
}

export class FullRecoveryStatusDto {
  @ApiProperty({ enum: ['pending_approval', 'approved', 'rejected', 'completed', 'expired'] }) status!: string;
  @ApiPropertyOptional({ nullable: true }) reason!: string | null;
  @ApiPropertyOptional({ nullable: true, description: 'When approved: the vault key encrypted to your one-off key (RSA-OAEP SHA-256, base64)' }) rewrappedKey!: string | null;
  @ApiProperty({ type: KdfParamsOut }) kdfParams!: KdfParamsOut;
  @ApiProperty() expiresAt!: Date;
}

// ---------- smaller responses (GH-11: every endpoint documented) ----------

export class OkDto {
  @ApiProperty({ example: true }) ok!: boolean;
}

export class EndedDto {
  @ApiProperty({ description: 'How many sessions were ended' }) ended!: number;
}

export class LiveDto {
  @ApiProperty({ example: 'ok' }) status!: string;
  @ApiProperty({ example: '1.0.0' }) version!: string;
  @ApiProperty() startedAt!: string;
}

export class PublicConfigDto {
  @ApiProperty({ example: ['thebridge.com'] }) allowedEmailDomains!: string[];
  @ApiProperty({ type: KdfParamsOut }) kdfDefaults!: KdfParamsOut;
  @ApiProperty({ example: 'localhost' }) rpId!: string;
  @ApiPropertyOptional({ nullable: true, description: 'Company recovery public key (PEM, RSA-OAEP SHA-256); null when not set up' }) recoveryPublicKey!: string | null;
  @ApiProperty({ example: 10 }) idleTimeoutMinutes!: number;
  @ApiProperty({ example: 30 }) clipboardClearSeconds!: number;
  @ApiProperty({ example: 12 }) minPasswordLength!: number;
  @ApiProperty({ example: 5000 }) vaultMaxItems!: number;
}

export class DevMailDto {
  @ApiProperty() to!: string;
  @ApiProperty() subject!: string;
  @ApiProperty() text!: string;
}

export class SignupVerifyDto {
  @ApiProperty() email!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: KdfParamsOut }) kdfParams!: KdfParamsOut;
}

/** WebAuthn options as produced by SimpleWebAuthn; pass straight to @simplewebauthn/browser. */
export class WebAuthnOptionsDto {
  @ApiProperty({ description: 'base64url challenge, single use, 5 minutes' }) challenge!: string;
  @ApiPropertyOptional({ example: 'localhost' }) rpId?: string;
  @ApiPropertyOptional({ example: 60000 }) timeout?: number;
  @ApiPropertyOptional({ example: 'required' }) userVerification?: string;
  @ApiPropertyOptional({ type: [Object], description: 'Sign-in/step-up: your passkeys (with "hybrid" for the QR code). Recovery: empty (discoverable)' }) allowCredentials?: object[];
  @ApiPropertyOptional({ type: Object, description: 'Registration only: rp, user, pubKeyCredParams, excludeCredentials, authenticatorSelection, extensions.prf' }) rp?: object;
}

export class RemovedDeviceDto {
  @ApiProperty({ type: PasskeyDto }) removed!: PasskeyDto;
}

export class TrashedDto {
  @ApiProperty() id!: string;
  @ApiProperty() revision!: number;
  @ApiProperty({ example: true }) deleted!: boolean;
  @ApiProperty() purgeAfter!: Date;
}

export class PurgedDto {
  @ApiProperty() id!: string;
  @ApiProperty() revision!: number;
  @ApiProperty({ example: true }) purged!: boolean;
}

export class StepUpDto {
  @ApiProperty({ example: true }) ok!: boolean;
  @ApiProperty({ example: 5 }) validForMinutes!: number;
}

export class PasswordChangedDto {
  @ApiProperty({ example: true }) ok!: boolean;
  @ApiProperty() otherSessionsEnded!: number;
}

export class SessionEndedDto {
  @ApiProperty({ example: true }) ended!: boolean;
  @ApiProperty({ description: 'True when you ended the session you are using' }) current!: boolean;
}

export class RecoveryCompletedDto {
  @ApiProperty({ example: true }) ok!: boolean;
  @ApiProperty({ example: 'sign_in' }) next!: string;
}

export class NotMeDto {
  @ApiProperty({ example: true }) ok!: boolean;
  @ApiProperty() ended!: number;
  @ApiPropertyOptional({ example: 'Change your master password and contact IT.' }) next?: string;
}

export class AdminRecoveryDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'pending_approval' }) status!: string;
  @ApiPropertyOptional({ nullable: true }) ip!: string | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() expiresAt!: Date;
  @ApiPropertyOptional({ nullable: true }) decidedAt!: Date | null;
  @ApiPropertyOptional({ nullable: true }) reason!: string | null;
  @ApiProperty() userId!: string;
  @ApiProperty() email!: string;
  @ApiProperty() name!: string;
}

export class DecisionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['approved', 'rejected'] }) status!: string;
}
