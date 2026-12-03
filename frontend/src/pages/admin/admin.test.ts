import { describe, expect, it } from 'vitest'
import { auditLabel } from '@/flows/admin'
import { periodStart } from './audit/audit-filters'

describe('audit log filters', () => {
  const now = Date.parse('2026-12-01T12:00:00Z')
  it('turns a period into a start date', () => {
    expect(periodStart('day', now)).toBe('2026-11-30T12:00:00.000Z')
    expect(periodStart('week', now)).toBe('2026-11-24T12:00:00.000Z')
    expect(periodStart('all', now)).toBeUndefined()
  })
  it('names events in words, and falls back to the raw name', () => {
    expect(auditLabel('admin.user_unlocked')).toBe('Account unlocked')
    expect(auditLabel('something.new')).toBe('something.new')
  })
})
