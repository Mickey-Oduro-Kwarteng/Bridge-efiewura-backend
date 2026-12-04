import { describe, expect, it } from 'vitest'
import { describeUserAgent } from '@/lib/user-agent'
import { activityIcon } from '@/features/activity/activity-icons'

describe('browser names for sessions', () => {
  it('names common browsers and systems', () => {
    expect(
      describeUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0',
      ),
    ).toMatchObject({ label: 'Edge on Windows', mobile: false })
    expect(
      describeUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      ),
    ).toMatchObject({ label: 'Safari on iPhone', mobile: true })
    expect(
      describeUserAgent(
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
      ),
    ).toMatchObject({ label: 'Chrome on Android', mobile: true })
  })
  it('copes with nothing to go on', () => {
    expect(describeUserAgent(null).label).toBe('Unknown browser')
    expect(describeUserAgent('curl/8.0').label).toBe('Unknown browser')
  })
})

describe('activity icons', () => {
  it('marks failures and security events as bad', () => {
    expect(activityIcon('signin.password_failed').bad).toBe(true)
    expect(activityIcon('security.not_me').bad).toBe(true)
    expect(activityIcon('signin.completed').bad).toBe(false)
    expect(activityIcon('signin.otp_failed').bad).toBe(true)
    expect(activityIcon('stepup.completed').bad).toBe(false)
  })
})
