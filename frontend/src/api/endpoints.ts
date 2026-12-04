/**
 * Every backend endpoint as a typed function. Pages and flows call these, never `fetch`.
 * Paths are relative to /api/v1. The mock (src/mocks) answers exactly these.
 */
import { http } from './client'
import type * as T from './types'

const enc = encodeURIComponent

export const api = {
  system: {
    config: () => http.get<T.PublicConfig>('/config'),
    /** DEV ONLY: last emails the backend "sent" (DEV_INBOX=true, or the mock). */
    devInbox: () => http.get<T.DevMail[]>('/dev/inbox'),
  },

  signup: {
    start: (body: { email: string; name: string }) => http.post<T.Message>('/signup/start', body),
    verify: (token: string) => http.post<T.SignupVerify>('/signup/verify', { token }),
    /** Creates the account and signs the person in (full session). */
    complete: (body: T.SignupComplete) => http.post<T.SignupCompleted>('/signup/complete', body),
  },

  auth: {
    prelogin: (email: string) => http.post<T.Prelogin>('/auth/prelogin', { email }),
    /** Step 1: a partial session; a 6-digit code is emailed. */
    password: (body: { email: string; authProof: string }) =>
      http.post<T.PasswordOk>('/auth/password', body),
    /** Step 2: the emailed code. Full session plus the wrapped vault key. */
    code: (code: string) => http.post<T.SignIn>('/auth/code', { code }),
    /** A new code (the old one stops working). OTP_COOLDOWN / OTP_LIMIT when asked too often. */
    resendCode: () => http.post<T.OtpSent>('/auth/code/resend'),
    session: () => http.get<T.SessionInfo>('/auth/session'),
    logout: () => http.post<void>('/auth/logout'),
    logoutAll: () => http.post<T.Ended>('/auth/logout-all'),
  },

  vault: {
    /** All live items, or with `since`, every change after that revision (including deletions). */
    list: (since?: number) => http.get<T.VaultList>('/vault/items', { since }),
    get: (id: string) => http.get<T.VaultItem>(`/vault/items/${enc(id)}`),
    create: (encryptedData: string) => http.post<T.VaultItem>('/vault/items', { encryptedData }),
    /** 409 VAULT_CONFLICT when `revision` isn't the latest; the error's `current` has the latest. */
    update: (id: string, body: { encryptedData: string; revision: number }) =>
      http.put<T.VaultItem>(`/vault/items/${enc(id)}`, body),
    /** Moves the item to the trash for 30 days. */
    remove: (id: string) => http.delete<T.Trashed>(`/vault/items/${enc(id)}`),
    trash: () => http.get<T.TrashItem[]>('/vault/trash'),
    restore: (id: string) => http.post<T.VaultItem>(`/vault/items/${enc(id)}/restore`),
    purge: (id: string) => http.delete<T.Purged>(`/vault/trash/${enc(id)}`),
  },

  account: {
    me: () => http.get<T.Account>('/account'),
    /** Emails a code before a sensitive action. */
    stepUpSend: () => http.post<T.OtpSent>('/account/step-up/send'),
    /** A right code allows sensitive actions for 5 minutes. */
    stepUpVerify: (code: string) => http.post<T.StepUp>('/account/step-up/verify', { code }),
    /** Needs an emailed-code check in the last 5 minutes. Ends every other session. */
    changePassword: (body: T.ChangePassword) =>
      http.post<T.PasswordChanged>('/account/password', body),
    sessions: () => http.get<T.SessionRow[]>('/account/sessions'),
    endSession: (id: string) => http.delete<T.SessionEnded>(`/account/sessions/${enc(id)}`),
    activity: (page = 1, pageSize = 50) =>
      http.get<T.Page<T.ActivityRow>>('/account/activity', { page, pageSize }),
  },

  recovery: {
    // Forgot the master password: an admin approves, this browser keeps a one-off key meanwhile.
    fullStart: (email: string) => http.post<T.Message>('/recovery/full/start', { email }),
    fullVerify: (body: { token: string; recipientPublicKey: string }) =>
      http.post<T.FullRecoveryRequest>('/recovery/full/verify', body),
    fullStatus: (recoveryToken: string) =>
      http.post<T.FullRecoveryStatus>('/recovery/full/status', { recoveryToken }),
    fullComplete: (body: T.RecoveryComplete) =>
      http.post<T.RecoveryCompleted>('/recovery/full/complete', body),
  },

  security: {
    /** The "This wasn't me" link from a security email. */
    notMe: (token: string) => http.post<T.NotMe>('/security/not-me', { token }),
  },

  admin: {
    users: (query: T.AdminUsersQuery = {}) => http.get<T.Page<T.AdminUser>>('/admin/users', query),
    user: (id: string) => http.get<T.AdminUser>(`/admin/users/${enc(id)}`),
    /** Disable/enable and/or change role. Needs step-up. */
    updateUser: (id: string, body: { active?: boolean; role?: T.Role }) =>
      http.patch<T.AdminUser>(`/admin/users/${enc(id)}`, body),
    unlockUser: (id: string) => http.post<T.AdminUser>(`/admin/users/${enc(id)}/unlock`),
    revokeSessions: (id: string) => http.post<T.Ended>(`/admin/users/${enc(id)}/sessions/revoke`),
    audit: (query: T.AuditQuery = {}) => http.get<T.Page<T.AuditRow>>('/admin/audit', query),
    settings: () => http.get<T.Settings>('/admin/settings'),
    /** Needs step-up. Send only what changes. */
    updateSettings: (body: Partial<T.Settings>) => http.put<T.Settings>('/admin/settings', body),
    recoveries: (status: T.RecoveryRequestStatus = 'pending_approval') =>
      http.get<T.AdminRecovery[]>('/admin/recoveries', { status }),
    approveRecovery: (id: string) => http.post<T.Decision>(`/admin/recoveries/${enc(id)}/approve`),
    rejectRecovery: (id: string, reason?: string) =>
      http.post<T.Decision>(`/admin/recoveries/${enc(id)}/reject`, reason ? { reason } : {}),
  },
}

export type Api = typeof api
