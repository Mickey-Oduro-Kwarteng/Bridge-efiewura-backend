/** Signed-in pages, inside the app shell. Admin pages are in admin.tsx. */
import type { RouteObject } from 'react-router'
import { AppShell } from '@/layouts'
import GeneratorPage from '@/pages/generator/GeneratorPage'
import ItemPage from '@/pages/item/ItemPage'
import { AddItemPage, EditItemPage } from '@/pages/item-form/ItemFormPage'
import { AppPlaceholder } from '@/pages/Placeholder'
import TrashPage from '@/pages/trash/TrashPage'
import VaultPage from '@/pages/vault/VaultPage'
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
          { path: paths.vault, element: <VaultPage /> },
          { path: paths.vaultAdd, element: <AddItemPage /> },
          { path: `${paths.vault}/items/:id`, element: <ItemPage /> },
          { path: `${paths.vault}/items/:id/edit`, element: <EditItemPage /> },
          { path: paths.generator, element: <GeneratorPage /> },
          { path: paths.trash, element: <TrashPage /> },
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
