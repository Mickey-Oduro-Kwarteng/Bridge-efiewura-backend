import { describe, expect, it } from 'vitest'
import { generatePassword } from './generator'
import { checkMasterPassword, passwordStrength } from './master-password'
import { ApiError } from '@/api/errors'

describe('master password rules', () => {
  const who = { name: 'Ama Owusu', email: 'ama.owusu@thebridge.com' }

  it('accepts a long, personal-free password', () => {
    expect(checkMasterPassword('Kente-Lantern-Harbour-42', who)).toMatchObject({
      ok: true,
      failed: [],
    })
  })

  it('needs 12 characters', () => {
    expect(checkMasterPassword('Short-pw-1', who).failed).toContain('length')
  })

  it("refuses the person's name or email", () => {
    expect(checkMasterPassword('owusu-loves-tea-2026', who).failed).toContain('personal')
    expect(checkMasterPassword('AMA.OWUSU-whatever-77', who).failed).toContain('personal')
  })

  it('refuses passwords built on common words', () => {
    expect(checkMasterPassword('Password12345678', who).failed).toContain('common')
    expect(checkMasterPassword('welcome-thebridge-1', who).failed).toContain('common')
    expect(checkMasterPassword('Lantern-password-Harbour-Kente', who).ok).toBe(true)
  })

  it('rates strength roughly', () => {
    expect(passwordStrength('')).toBe(0)
    expect(passwordStrength('aaaaaaaaaaaa')).toBeLessThanOrEqual(1)
    expect(passwordStrength('Kente-Lantern-Harbour-42')).toBeGreaterThanOrEqual(3)
  })
})

describe('password generator', () => {
  it('uses every chosen kind of character and the right length', () => {
    for (let i = 0; i < 50; i++) {
      const p = generatePassword({
        length: 16,
        lowercase: true,
        uppercase: true,
        digits: true,
        symbols: true,
        avoidAmbiguous: true,
      })
      expect(p).toHaveLength(16)
      expect(p).toMatch(/[a-z]/)
      expect(p).toMatch(/[A-Z]/)
      expect(p).toMatch(/[0-9]/)
      expect(p).toMatch(/[^A-Za-z0-9]/)
      expect(p).not.toMatch(/[0O1lI|]/)
    }
  })

  it('needs at least one kind', () => {
    expect(() =>
      generatePassword({
        length: 10,
        lowercase: false,
        uppercase: false,
        digits: false,
        symbols: false,
        avoidAmbiguous: false,
      }),
    ).toThrow()
  })
})

describe('ApiError', () => {
  it('keeps the code and extras from the server', () => {
    const e = ApiError.from(423, {
      statusCode: 423,
      code: 'ACCOUNT_LOCKED',
      message: 'Locked.',
      retryAfter: '2026-12-01T10:00:00.000Z',
    })
    expect(e.code).toBe('ACCOUNT_LOCKED')
    expect(e.message).toBe('Locked.')
    expect(e.retryAfter?.toISOString()).toBe('2026-12-01T10:00:00.000Z')
  })

  it('gives codes to errors the server sends without one', () => {
    expect(ApiError.from(400, { message: ['email must be an email'] }).code).toBe('VALIDATION')
    expect(ApiError.from(429, {}).code).toBe('RATE_LIMITED')
    expect(ApiError.from(500, {}).code).toBe('UNKNOWN')
    expect(ApiError.from(418, { code: 'SOMETHING_NEW', message: 'x' }).code).toBe('UNKNOWN')
  })
})
