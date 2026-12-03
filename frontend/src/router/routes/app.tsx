/** Signed-in pages, inside the app shell. Admin pages are in admin.tsx. */
import { Navigate, type RouteObject } from 'react-router'
import { AppShell } from '@/layouts'
import AccountPage from '@/pages/account/AccountPage'
import AddDevicePage from '@/pages/account/AddDevicePage'
import ChangePasswordPage from '@/pages/account/ChangePasswordPage'
import GeneratorPage from '@/pages/generator/GeneratorPage'
import ItemPage from '@/pages/item/ItemPage'
import { AddItemPage, EditItemPage } from '@/pages/item-form/ItemFormPage'
import TrashPage from '@/pages/trash/TrashPage'
import VaultPage from '@/pages/vault/VaultPage'
import { RequireUnlocked } from '../guards'
import { paths } from '../paths'
import { adminRoutes } from './admin'

const toAccount = <Navigate to={paths.account} replace />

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
          { path: paths.account, element: <AccountPage /> },
          { path: paths.accountPassword, element: <ChangePasswordPage /> },
          { path: paths.accountAddDevice, element: <AddDevicePage /> },
          // Devices, sessions and activity are sections of the account page.
          { path: paths.accountDevices, element: toAccount },
          { path: paths.accountSessions, element: toAccount },
          { path: paths.accountActivity, element: toAccount },
          ...adminRoutes,
        ],
      },
    ],
  },
]
