/** Admin pages (inside the app shell; admins only). */
import { Navigate, type RouteObject } from 'react-router'
import { AppPlaceholder } from '@/pages/Placeholder'
import { RequireAdmin } from '../guards'
import { paths } from '../paths'

const p = (title: string, does: string, flows: string[]) => (
  <AppPlaceholder title={title} does={does} flows={flows} phase={5} />
)

export const adminRoutes: RouteObject[] = [
  {
    element: <RequireAdmin />,
    children: [
      { path: paths.admin, element: <Navigate to={paths.adminUsers} replace /> },
      {
        path: paths.adminUsers,
        element: p('Staff & access', 'Search, filter by status, page.', ['listStaff()']),
      },
      {
        path: `${paths.adminUsers}/:id`,
        element: p(
          'Staff member',
          'Disable/enable, role, unlock, sign out everywhere. No vault data, by design.',
          [
            'getStaff()',
            'setStaffActive()',
            'setStaffRole()',
            'unlockStaff()',
            'signOutStaffEverywhere()',
          ],
        ),
      },
      {
        path: paths.adminRecoveries,
        element: p(
          'Recoveries',
          'Full-recovery requests: approve (never your own) or reject with a reason.',
          ['listRecoveries()', 'approveRecovery()', 'rejectRecovery()'],
        ),
      },
      {
        path: paths.adminAudit,
        element: p('Audit log', 'Filter by person, event and dates.', [
          'auditLog()',
          'AUDIT_EVENTS',
        ]),
      },
      {
        path: paths.adminSettings,
        element: p('Settings', 'Allowed email domains, idle timeout, lockout rules.', [
          'getSettings()',
          'saveSettings()',
        ]),
      },
    ],
  },
]
