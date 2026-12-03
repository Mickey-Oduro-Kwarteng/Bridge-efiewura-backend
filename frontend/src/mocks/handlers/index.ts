import { accountHandlers } from './account'
import { adminHandlers } from './admin'
import { authHandlers } from './auth'
import { passkeyHandlers } from './passkeys'
import { recoveryHandlers } from './recovery'
import { securityHandlers } from './security'
import { signupHandlers } from './signup'
import { systemHandlers } from './system'
import { vaultHandlers } from './vault'

/** Every endpoint of the Gatehouse API, mocked. */
export const handlers = [
  ...systemHandlers,
  ...signupHandlers,
  ...authHandlers,
  ...passkeyHandlers,
  ...vaultHandlers,
  ...accountHandlers,
  ...recoveryHandlers,
  ...securityHandlers,
  ...adminHandlers,
]
