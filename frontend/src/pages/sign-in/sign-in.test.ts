import { describe, expect, it } from 'vitest'
import { ApiError } from '@/api/errors'
import type { UserBrief } from '@/api/types'
import type { VaultKey } from '@/crypto/gatehouse'
import { forgetLastUser, markSignedOut, markUnlocked, sessionStore } from '@/session/session'
import { errorMessage } from '@/lib/error-message'
import { mustRestart, reasonText, signInError } from './messages'

const AMA: UserBrief = {
  id: 'u1',
  email: 'ama.owusu@thebridge.com',
  name: 'Ama Owusu',
  role: 'staff',
}
const key = () => new Uint8Array(32) as unknown as VaultKey

describe('why the sign-in page is shown', () => {
  it('explains each reason, using the idle timeout', () => {
    expect(reasonText('idle', 15)).toContain('15 minutes')
    expect(reasonText('locked', 10)).toContain('locked')
    expect(reasonText('password-changed', 10)).toContain('new one')
    expect(reasonText('unfinished-sign-in', 10)).toContain('Start again')
    expect(reasonText('signed-out', 10)).toBeNull()
    expect(reasonText(null, 10)).toBeNull()
  })
})

describe('sign-in errors', () => {
  it('says when a locked account opens again', () => {
    const e = new ApiError(423, 'ACCOUNT_LOCKED', 'Too many failed attempts.', {
      retryAfter: '2026-11-30T14:32:00Z',
    })
    expect(signInError(e)).toMatch(/^Too many failed attempts\. Sign-in opens again at /)
  })
  it('shows the server message otherwise', () => {
    expect(
      signInError(new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.')),
    ).toBe('Email or password is incorrect.')
  })
  it('spots a half-finished sign-in that has to start again', () => {
    expect(mustRestart(new ApiError(401, 'NOT_SIGNED_IN', 'Please sign in.'))).toBe(true)
    expect(mustRestart(new ApiError(429, 'OTP_LIMIT', 'Too many codes sent.'))).toBe(true)
    expect(mustRestart(new ApiError(401, 'OTP_INVALID', 'That code is not right.'))).toBe(false)
  })
  it('says how many tries a wrong code has left, and how long to wait for a new one', () => {
    const wrong = (triesLeft: number) =>
      new ApiError(401, 'OTP_INVALID', 'That code is not right.', { triesLeft })
    expect(errorMessage(wrong(3))).toBe('That code is not right. 3 tries left.')
    expect(errorMessage(wrong(1))).toBe('That code is not right. 1 try left.')
    expect(errorMessage(wrong(0))).toMatch(/no longer works/)
    expect(
      errorMessage(new ApiError(429, 'OTP_COOLDOWN', 'Wait.', { retryAfterSeconds: 12 })),
    ).toMatch(/in 12 seconds/)
  })
})

describe('"Welcome back" memory', () => {
  it('remembers the person after an idle or remote sign-out', () => {
    markUnlocked(AMA, key())
    markSignedOut('idle', { broadcast: false })
    expect(sessionStore.get()).toMatchObject({ status: 'signed-out', user: null, lastUser: AMA })
  })
  it('forgets them after a deliberate sign-out or "Not you?"', () => {
    markUnlocked(AMA, key())
    markSignedOut('session-ended', { broadcast: false })
    forgetLastUser()
    expect(sessionStore.get().lastUser).toBeNull()

    markUnlocked(AMA, key())
    markSignedOut('signed-out', { broadcast: false })
    expect(sessionStore.get().lastUser).toBeNull()
  })
})
