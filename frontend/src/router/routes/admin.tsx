/** Admin pages (inside the app shell; admins only). */
import { Navigate, type RouteObject } from 'react-router'
import AuditPage from '@/pages/admin/audit/AuditPage'
import RecoveriesPage from '@/pages/admin/recoveries/RecoveriesPage'
import SettingsPage from '@/pages/admin/settings/SettingsPage'
import StaffMemberPage from '@/pages/admin/staff-member/StaffMemberPage'
import StaffPage from '@/pages/admin/staff/StaffPage'
import { RequireAdmin } from '../guards'
import { paths } from '../paths'

export const adminRoutes: RouteObject[] = [
  {
    element: <RequireAdmin />,
    children: [
      { path: paths.admin, element: <Navigate to={paths.adminUsers} replace /> },
      { path: paths.adminUsers, element: <StaffPage /> },
      { path: `${paths.adminUsers}/:id`, element: <StaffMemberPage /> },
      { path: paths.adminRecoveries, element: <RecoveriesPage /> },
      { path: paths.adminAudit, element: <AuditPage /> },
      { path: paths.adminSettings, element: <SettingsPage /> },
    ],
  },
]
