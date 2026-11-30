/**
 * Friendly names for the API's request and response shapes.
 *
 * Most come straight from the generated `schema.d.ts` (run `pnpm gen:api` after the backend's
 * openapi.json changes). The generator turns nullable strings into `Record<string, never> | null`,
 * so `Fix` maps those back to `string | null`. A few responses carry fields the spec leaves out;
 * those are added by hand below.
 */
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
  AuthenticationResponseJSON,
} from '@simplewebauthn/browser'
import type { components } from './schema'

type Schemas = components['schemas']
type Loose = Record<string, never>
type FixField<V> = [NonNullable<V>] extends [Loose] ? string | Extract<V, null | undefined> : V
type Fix<T> = { [K in keyof T]: FixField<T[K]> }

// ---------- shared ----------
export type Role = 'staff' | 'admin'
export type SessionStage = 'partial' | 'enrol' | 'full'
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

// ---------- WebAuthn ----------
export type RegistrationOptions = PublicKeyCredentialCreationOptionsJSON
export type AuthenticationOptions = PublicKeyCredentialRequestOptionsJSON
export type RegistrationResponse = RegistrationResponseJSON
export type AuthenticationResponse = AuthenticationResponseJSON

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
/** `next` says what to do; sign-up adds `user`, lost-device recovery adds `vault`. */
export type NextStep = Schemas['NextStepDto'] & {
  next: 'passkey' | 'register_passkey' | 'sign_in' | string
  user?: Omit<UserBrief, 'role'>
  vault?: VaultUnlock
}
export type SignIn = { csrfToken: string; user: UserBrief; vault: VaultUnlock }
export type SessionInfo = Omit<Schemas['SessionInfoDto'], 'user'> & { user: UserBrief }

// ---------- passkeys ----------
export type Passkey = Fix<Schemas['PasskeyDto']>
export type PasskeyRegistered = { csrfToken: string; passkey: Passkey }
export type RemovedDevice = { removed: Passkey }

// ---------- vault ----------
export type VaultItem = Fix<Schemas['VaultItemDto']>
export type VaultList = { revision: number; items: VaultItem[] }
export type Trashed = Schemas['TrashedDto']
export type TrashItem = Schemas['TrashItemDto']
export type Purged = Schemas['PurgedDto']

// ---------- account ----------
export type Account = Omit<Fix<Schemas['AccountDto']>, 'devices' | 'role'> & {
  role: Role
  devices: Passkey[]
}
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
export type RecoveryVerified = Omit<Schemas['RecoveryVerifiedDto'], 'kdfParams'> & {
  kdfParams: KdfParams
}
export type RecoveryComplete = PasswordSetup & { recoveryToken: string }
export type RecoveryCompleted = Schemas['RecoveryCompletedDto']
export type FullRecoveryRequest = Schemas['FullRecoveryRequestDto']
export type FullRecoveryStatusValue = Schemas['FullRecoveryStatusDto']['status']
export type FullRecoveryStatus = Omit<Fix<Schemas['FullRecoveryStatusDto']>, 'kdfParams'> & {
  kdfParams: KdfParams
}
export type NotMe = Schemas['NotMeDto']

// ---------- admin ----------
/** A row of GET /admin/users. `devices` is a count. */
export type AdminUser = Fix<Schemas['AdminUserDto']>
/** GET /admin/users/:id (and admin changes): same fields, but `devices` is the list of devices. */
export type AdminUserWithDevices = Omit<AdminUser, 'devices'> & { devices: Passkey[] }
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
