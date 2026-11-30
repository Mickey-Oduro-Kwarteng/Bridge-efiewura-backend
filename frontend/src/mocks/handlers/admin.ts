/** Mirrors the backend's admin controllers, split by area. */
import { adminRecoveryHandlers } from './admin-recoveries'
import { adminSettingsHandlers } from './admin-settings'
import { adminStaffHandlers } from './admin-staff'

export const adminHandlers = [
  ...adminStaffHandlers,
  ...adminSettingsHandlers,
  ...adminRecoveryHandlers,
]
