/**
 * Every route in one place. The ones marked EMAIL are links the backend puts in its emails:
 * their paths and `?token=` parameter must not change.
 */
export const paths = {
  root: '/',

  // public
  signIn: '/signin',
  signUp: '/signup',
  signUpConfirm: '/signup/confirm', // EMAIL: ?token=
  setupDevice: '/setup-device', // register Face ID after sign-up or recovery
  recover: '/recover',
  recoverFaceId: '/recover/face-id',
  recoverDevice: '/recover/device', // EMAIL: ?token=
  recoverFull: '/recover/full', // EMAIL: ?token=
  notMe: '/security/not-me', // EMAIL: ?token=

  // signed in
  vault: '/vault',
  vaultAdd: '/vault/add',
  vaultItem: (id: string) => `/vault/items/${encodeURIComponent(id)}`,
  vaultEdit: (id: string) => `/vault/items/${encodeURIComponent(id)}/edit`,
  trash: '/vault/trash',
  generator: '/generator',
  account: '/account',
  accountDevices: '/account/devices',
  accountAddDevice: '/account/devices/add',
  accountPassword: '/account/password',
  accountSessions: '/account/sessions',
  accountActivity: '/account/activity',

  // admin
  admin: '/admin',
  adminUsers: '/admin/users',
  adminUser: (id: string) => `/admin/users/${encodeURIComponent(id)}`,
  adminRecoveries: '/admin/recoveries', // EMAIL (to admins)
  adminAudit: '/admin/audit',
  adminSettings: '/admin/settings',
} as const
