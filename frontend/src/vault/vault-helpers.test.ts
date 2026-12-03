import { describe, expect, it } from 'vitest'
import { emptyItem, type VaultItemData } from '@/crypto/vault-item'
import { daysUntil, formatClock, relativeTime } from '@/lib/time'
import { displayUrl, safeHref } from '@/lib/url'
import { changedFields, describeFields } from './diff'
import { needsAttention, reusedBy, summarise, vaultHealth } from './health'
import type { DecryptedItem } from './vault'

const item = (id: string, data: Partial<VaultItemData> | null): DecryptedItem => ({
  id,
  revision: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  data: data ? { ...emptyItem(), ...data } : null,
})

describe('password health', () => {
  const items = [
    item('aws', { site: 'AWS', password: 'Hk8&wN3@cY6!pE1s' }),
    item('mc', { site: 'Mailchimp', password: 'mailchimp2024' }),
    item('wifi', { site: 'Office Wi-Fi', password: 'Accra-Harbour-Wave-55' }),
    item('sms', { site: 'SMS Blue', password: 'Accra-Harbour-Wave-55' }),
    item('empty', { site: 'No password' }),
    item('broken', null),
  ]
  const h = vaultHealth(items)

  it('rates each password', () => {
    expect(h.get('aws')?.health).toBe('strong')
    expect(h.get('mc')?.health).toBe('weak')
    expect(h.get('wifi')).toMatchObject({ health: 'reused', reusedWith: ['SMS Blue'] })
    expect(h.get('sms')).toMatchObject({ health: 'reused', reusedWith: ['Office Wi-Fi'] })
    expect(h.get('empty')?.health).toBe('none')
    expect(h.get('broken')?.health).toBe('none')
  })

  it('counts what needs attention', () => {
    expect(summarise(h)).toEqual({ strong: 1, weak: 1, reused: 2, attention: 3 })
    expect(needsAttention(h.get('aws'))).toBe(false)
    expect(needsAttention(h.get('mc'))).toBe(true)
  })

  it('warns about reuse while typing, ignoring the item itself', () => {
    expect(reusedBy(items, 'Accra-Harbour-Wave-55', 'wifi')).toEqual(['SMS Blue'])
    expect(reusedBy(items, 'brand-new-one')).toEqual([])
    expect(reusedBy(items, '')).toEqual([])
  })
})

describe('changed fields (edit conflicts)', () => {
  const base = { ...emptyItem(), site: 'GitHub', password: 'a', notes: '' }
  it('names what changed, in a fixed order', () => {
    expect(changedFields(base, { ...base, notes: 'x', password: 'b' })).toEqual([
      'Password',
      'Notes',
    ])
    expect(describeFields(['Password', 'Notes'])).toBe('Password, notes')
    expect(describeFields([])).toBe('Nothing')
    expect(changedFields(base, null)).toEqual([])
  })
})

describe('website links', () => {
  it('only opens http(s)', () => {
    expect(safeHref('figma.com')).toBe('https://figma.com/')
    expect(safeHref('http://intranet.local/x')).toBe('http://intranet.local/x')
    expect(safeHref('javascript:alert(1)')).toBeNull()
    expect(safeHref('data:text/html,hi')).toBeNull()
    expect(safeHref('not a url')).toBeNull()
    expect(safeHref('')).toBeNull()
  })
  it('shortens for display', () => {
    expect(displayUrl('https://www.figma.com/')).toBe('figma.com')
  })
})

describe('time in words', () => {
  const now = Date.parse('2026-12-01T12:00:00Z')
  it('says how long ago', () => {
    expect(relativeTime(now - 10_000, now)).toBe('just now')
    expect(relativeTime(now - 5 * 60_000, now)).toBe('5 minutes ago')
    expect(relativeTime(now - 86_400_000, now)).toBe('yesterday')
    expect(relativeTime(now - 3 * 7 * 86_400_000, now)).toBe('3 weeks ago')
  })
  it('counts days left and clocks', () => {
    expect(daysUntil('2026-12-05T12:00:00Z', now)).toBe(4)
    expect(daysUntil('2026-11-01T00:00:00Z', now)).toBe(0)
    expect(formatClock(492_000)).toBe('8:12')
  })
})
