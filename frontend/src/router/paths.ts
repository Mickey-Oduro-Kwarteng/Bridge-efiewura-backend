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
  recover: '/recover', // forgot the master password: asks for the email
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
