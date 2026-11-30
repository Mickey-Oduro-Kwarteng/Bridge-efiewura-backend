/**
 * The mock server's toolkit, re-exported from core/ so handlers import from one place.
 * See core/router.ts for how a request is handled.
 */
export * from './core/constants'
export type { Ctx } from './core/context'
export { route, setMockLatency } from './core/router'
export { endAllSessions, replaceSession, resolveSession, startSession } from './core/sessions'
export { maskEmail, normaliseEmail, str } from './core/validate'
export {
  assertionLooksValid,
  consumeChallenge,
  credentialIdOf,
  storeChallenge,
} from './core/webauthn'
