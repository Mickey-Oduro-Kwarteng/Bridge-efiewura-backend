/** Signed-in pages, inside the app shell. Admin pages are in admin.tsx. */
import type { RouteObject } from 'react-router'
import { AppShell } from '@/layouts'
import { AppPlaceholder } from '@/pages/Placeholder'
import { RequireUnlocked } from '../guards'
import { paths } from '../paths'
import { adminRoutes } from './admin'

const p = (title: string, does: string, flows: string[], phase: number) => (
  <AppPlaceholder title={title} does={does} flows={flows} phase={phase} />
)

export const appRoutes: RouteObject[] = [
  {
    element: <RequireUnlocked />,
    children: [
      {
        element: <AppShell />,
        children: [
          {
            path: paths.vault,
            element: p(
              'Vault',
              'Your passwords: search, copy, and what needs attention.',
              ['loadVault()', 'syncVault()', 'searchItems()', 'copySecret()'],
              3,
            ),
          },
          {
            path: paths.vaultAdd,
            element: p(
              'Add password',
              'One form for adding and editing.',
              ['addItem()', 'generatePassword()'],
              3,
            ),
          },
          {
            path: paths.generator,
            element: p(
              'Password generator',
              'Length, character sets, copy.',
              ['generatePassword()'],
              3,
            ),
          },
          {
            path: paths.trash,
            element: p(
              'Trash',
              'Restore, or delete for good; each item shows when it will be wiped.',
              ['listTrash()', 'restoreItem()', 'deleteForever()'],
              3,
            ),
          },
          {
            path: paths.account,
            element: p(
              'Account & security',
              'Devices, master password, sessions, activity.',
              ['myAccount()'],
              4,
            ),
          },
          {
            path: paths.accountDevices,
            element: p(
              'Devices',
              'Add, rename, remove (never the last).',
              ['listDevices()', 'registerDevice()', 'renameDevice()', 'removeDevice()'],
              4,
            ),
          },
          {
            path: paths.accountPassword,
            element: p(
              'Change master password',
              'Current + new password.',
              ['changeMasterPassword()', 'checkMasterPassword()'],
              4,
            ),
          },
          {
            path: paths.accountSessions,
            element: p(
              'Sessions',
              'Where you are signed in; end one, or sign out everywhere.',
              ['listSessions()', 'endSession()', 'signOutEverywhere()'],
              4,
            ),
          },
          {
            path: paths.accountActivity,
            element: p(
              'My activity',
              'Sign-ins, failures, device and password changes.',
              ['myActivity()'],
              4,
            ),
          },
          ...adminRoutes,
        ],
      },
    ],
  },
]
