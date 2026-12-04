/**
 * Friendly names for the API's request and response shapes.
 *
 * Most come straight from the generated `schema.d.ts` (run `pnpm gen:api` after the backend's
 * openapi.json changes). The generator turns nullable strings into `Record<string, never> | null`,
 * so `Fix` maps those back to `string | null`. A few responses carry fields the spec leaves out;
 * those are added by hand below.
 */
import type { components } from './schema'

type Schemas = components['schemas']
type Loose = Record<string, never>
type FixField<V> = [NonNullable<V>] extends [Loose] ? string | Extract<V, null | undefined> : V
type Fix<T> = { [K in keyof T]: FixField<T[K]> }

// ---------- shared ----------
export type Role = 'staff' | 'admin'
/** partial: password checked, waiting for the emailed code. full: signed in. */
export type SessionStage = 'partial' | 'full'
export type KdfParams = {
  algorithm: 'argon2id'
  memoryKiB: number
  iterations: number
  parallelism: number
}
export type ApiErrorBody = Schemas['ErrorDto'] & Record<string, unknown>
export type Message = Schemas['MessageDto']
export type Ended = Schemas['EndedDto']

// ---------- system ----------
export type PublicConfig = Omit<Fix<Schemas['PublicConfigDto']>, 'kdfDefaults'> & {
  kdfDefaults: KdfParams
}
export type DevMail = Schemas['DevMailDto']

// ---------- sign-up / sign-in ----------
export type UserBrief = Omit<Schemas['UserBriefDto'], 'role'> & { role: Role }
export type VaultUnlock = Omit<Schemas['VaultUnlockDto'], 'kdfParams'> & { kdfParams: KdfParams }
export type Prelogin = { salt: string; kdfParams: KdfParams }
export type SignupVerify = Omit<Schemas['SignupVerifyDto'], 'kdfParams'> & { kdfParams: KdfParams }
/** The password material the browser sends whenever it sets a master password. */
export type PasswordSetup = {
  salt: string
  kdfParams: KdfParams
  authProof: string
  wrappedKeyPw: string
}
export type SignupComplete = PasswordSetup & { token: string; wrappedKeyCompany?: string }
/** Account made and signed in straight away (the confirm link proved the mailbox). */
export type SignupCompleted = { csrfToken: string; user: UserBrief }
/** A 6-digit code was emailed (sign-in step 2, or step-up). */
export type OtpSent = Schemas['OtpSentDto']
/** Sign-in step 1 passed: a partial session, and the code is on its way. */
export type PasswordOk = OtpSent & { csrfToken: string; next: 'code' }
export type SignIn = { csrfToken: string; user: UserBrief; vault: VaultUnlock }
export type SessionInfo = Omit<Schemas['SessionInfoDto'], 'user'> & { user: UserBrief }

// ---------- vault ----------
export type VaultItem = Fix<Schemas['VaultItemDto']>
export type VaultList = { revision: number; items: VaultItem[] }
export type Trashed = Schemas['TrashedDto']
export type TrashItem = Schemas['TrashItemDto']
export type Purged = Schemas['PurgedDto']

// ---------- account ----------
export type Account = Omit<Fix<Schemas['AccountDto']>, 'role'> & { role: Role }
export type StepUp = Schemas['StepUpDto']
export type ChangePassword = PasswordSetup & {
  currentAuthProof: string
  wrappedKeyCompany?: string
}
export type PasswordChanged = Schemas['PasswordChangedDto']
export type SessionRow = Fix<Schemas['SessionRowDto']>
export type SessionEnded = Schemas['SessionEndedDto']
export type ActivityRow = Fix<Schemas['ActivityRowDto']>
export type Page<T> = { page: number; pageSize: number; total: number; items: T[] }

// ---------- recovery ----------
export type RecoveryComplete = PasswordSetup & { recoveryToken: string }
export type RecoveryCompleted = Schemas['RecoveryCompletedDto']
export type FullRecoveryRequest = Schemas['FullRecoveryRequestDto']
export type FullRecoveryStatusValue = Schemas['FullRecoveryStatusDto']['status']
export type FullRecoveryStatus = Omit<Fix<Schemas['FullRecoveryStatusDto']>, 'kdfParams'> & {
  kdfParams: KdfParams
}
export type NotMe = Schemas['NotMeDto']

// ---------- admin ----------
/** A staff member as admins see them (list rows, the detail page and admin changes). */
export type AdminUser = Fix<Schemas['AdminUserDto']>
export type AdminUserStatus = AdminUser['status']
export type AdminUsersQuery = {
  q?: string
  status?: AdminUserStatus
  page?: number
  pageSize?: number
}
export type AuditRow = Omit<Fix<Schemas['AuditRowDto']>, 'detail'> & {
  detail: Record<string, unknown> | null
}
export type AuditQuery = {
  userId?: string
  event?: string
  from?: string
  to?: string
  page?: number
  pageSize?: number
}
export type Settings = Schemas['SettingsOutDto']
export type RecoveryRequestStatus = FullRecoveryStatusValue
export type AdminRecovery = Fix<Schemas['AdminRecoveryDto']> & { status: RecoveryRequestStatus }
export type Decision = Schemas['DecisionDto']
