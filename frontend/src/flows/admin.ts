/**
 * Admin actions (US-26 to US-30). Every change needs Face ID in the last 5 minutes; `withStepUp`
 * asks for it when the server says so. Admins never see vault data: there is none to show.
 */
import { api } from '@/api/endpoints'
import type {
  AdminUsersQuery,
  AuditQuery,
  RecoveryRequestStatus,
  Role,
  Settings,
} from '@/api/types'
import { withStepUp } from './step-up'

export const listStaff = (query: AdminUsersQuery = {}) => api.admin.users(query)
export const getStaff = (id: string) => api.admin.user(id)
export const setStaffActive = (id: string, active: boolean) =>
  withStepUp(() => api.admin.updateUser(id, { active }))
export const setStaffRole = (id: string, role: Role) =>
  withStepUp(() => api.admin.updateUser(id, { role }))
export const unlockStaff = (id: string) => withStepUp(() => api.admin.unlockUser(id))
export const signOutStaffEverywhere = (id: string) => withStepUp(() => api.admin.revokeSessions(id))

export const auditLog = (query: AuditQuery = {}) => api.admin.audit(query)
export const getSettings = () => api.admin.settings()
export const saveSettings = (patch: Partial<Settings>) =>
  withStepUp(() => api.admin.updateSettings(patch))

export const listRecoveries = (status: RecoveryRequestStatus = 'pending_approval') =>
  api.admin.recoveries(status)
export const approveRecovery = (id: string) => withStepUp(() => api.admin.approveRecovery(id))
export const rejectRecovery = (id: string, reason?: string) =>
  withStepUp(() => api.admin.rejectRecovery(id, reason))

/**
 * Audit event names, for the filter. The API doesn't publish this list yet (gap 3 for the
 * backend developer); this matches the backend code as of the current openapi.json.
 */
export const AUDIT_EVENTS: { event: string; label: string }[] = [
  { event: 'signin.completed', label: 'Signed in' },
  { event: 'signin.password_ok', label: 'Password accepted (Face ID next)' },
  { event: 'signin.password_failed', label: 'Wrong master password' },
  { event: 'signin.passkey_failed', label: 'Face ID check failed' },
  { event: 'account.locked', label: 'Sign-in locked' },
  { event: 'signout', label: 'Signed out' },
  { event: 'signout.everywhere', label: 'Signed out everywhere' },
  { event: 'session.ended', label: 'Session ended' },
  { event: 'stepup.completed', label: 'Face ID check passed' },
  { event: 'stepup.failed', label: 'Face ID check failed (step-up)' },
  { event: 'signup.started', label: 'Sign-up started' },
  { event: 'signup.completed', label: 'Sign-up completed' },
  { event: 'mail.cooldown', label: 'Email held back (cooldown)' },
  { event: 'passkey.registered', label: 'Device added' },
  { event: 'passkey.renamed', label: 'Device renamed' },
  { event: 'passkey.removed', label: 'Device removed' },
  { event: 'password.changed', label: 'Master password changed' },
  { event: 'recovery.passkey_verified', label: 'Face ID recovery started' },
  { event: 'recovery.passkey_failed', label: 'Face ID recovery failed' },
  { event: 'recovery.locked', label: 'Recovery locked' },
  { event: 'recovery.completed', label: 'Account recovered' },
  { event: 'recovery.device_started', label: 'Lost-device recovery started' },
  { event: 'recovery.device_verified', label: 'Lost-device recovery used' },
  { event: 'recovery.full_started', label: 'Full recovery started' },
  { event: 'recovery.full_requested', label: 'Full recovery requested' },
  { event: 'recovery.full_approved', label: 'Full recovery approved' },
  { event: 'recovery.full_rejected', label: 'Full recovery rejected' },
  { event: 'security.not_me', label: "Reported 'This wasn't me'" },
  { event: 'admin.user_disabled', label: 'Account disabled' },
  { event: 'admin.user_enabled', label: 'Account enabled' },
  { event: 'admin.user_unlocked', label: 'Account unlocked' },
  { event: 'admin.sessions_revoked', label: 'Signed out everywhere by an admin' },
  { event: 'admin.role_changed', label: 'Role changed' },
  { event: 'admin.settings_changed', label: 'Settings changed' },
]

export const auditLabel = (event: string) =>
  AUDIT_EVENTS.find((e) => e.event === event)?.label ?? event
