import { describe, expect, it } from 'vitest'
import { hostOf, matchSite } from './match'

describe('hostOf', () => {
  it('reads hosts from full URLs and bare domains', () => {
    expect(hostOf('https://www.GitHub.com/login')).toBe('github.com')
    expect(hostOf('figma.com')).toBe('figma.com')
    expect(hostOf('  admin.bluepos.internal:8443/x ')).toBe('admin.bluepos.internal')
  })
  it('gives null for nothing usable', () => {
    expect(hostOf('')).toBeNull()
    expect(hostOf(null)).toBeNull()
    expect(hostOf('not a url at all')).toBeNull()
  })
})

describe('matchSite', () => {
  it('finds bundled brand logos, including subdomains', () => {
    const gh = matchSite('https://github.com', 'GitHub')
    expect(gh.kind === 'brand' && gh.icon.title).toBe('GitHub')
    const mc = matchSite('login.mailchimp.com', 'Mailchimp')
    expect(mc.kind === 'brand' && mc.icon.title).toBe('MailChimp')
  })
  it('prefers the more specific Google product', () => {
    const m = matchSite('https://mail.google.com/mail', 'Work mail')
    expect(m.kind === 'brand' && m.icon.title).toBe('Gmail')
  })
  it('does not match look-alike domains', () => {
    expect(matchSite('https://notgithub.com', 'Phish').kind).toBe('letter')
  })
  it('shows the Bridge mark for company systems', () => {
    expect(matchSite('admin.bluepos.internal', 'BluePOS').kind).toBe('internal')
    expect(matchSite('https://payroll.thebridge.com', 'Payroll').kind).toBe('internal')
  })
  it('falls back to Wi-Fi or a letter with a stable colour', () => {
    expect(matchSite('', 'Office Wi-Fi').kind).toBe('wifi')
    const a = matchSite('aws.amazon.com', 'AWS console')
    const b = matchSite('aws.amazon.com', 'AWS console')
    expect(a).toEqual(b)
    expect(a.kind === 'letter' && a.letter).toBe('A')
    expect(matchSite(null, '  ')).toMatchObject({ kind: 'letter', letter: '?' })
  })
})
