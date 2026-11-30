import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatClock } from '@/features/auto-lock/useAutoLock'
import { initials } from '@/lib/initials'
import { displayScore } from './strength/strength'
import { toast, toastStore } from './toast/toast-store'

describe('displayScore', () => {
  it('shows 0 only when nothing is typed', () => {
    expect(displayScore(0, false)).toBe(0)
    expect(displayScore(0, true)).toBe(1)
    expect(displayScore(4, true)).toBe(4)
    expect(displayScore(9, true)).toBe(4)
  })
})

describe('initials', () => {
  it('takes first and last names', () => {
    expect(initials('Ama Owusu')).toBe('AO')
    expect(initials('  kofi  ')).toBe('K')
    expect(initials('Efua Adjoa Asante')).toBe('EA')
    expect(initials('')).toBe('?')
  })
})

describe('formatClock', () => {
  it('rounds up to whole seconds', () => {
    expect(formatClock(492_000)).toBe('8:12')
    expect(formatClock(59_001)).toBe('1:00')
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(-5)).toBe('0:00')
  })
})

describe('toast', () => {
  afterEach(() => vi.useRealTimers())

  it('shows one toast at a time and hides it after a few seconds', () => {
    vi.useFakeTimers()
    toast.show('First')
    const second = toast.show('Password copied', { countdown: 30 })
    expect(toastStore.get().current).toMatchObject({
      id: second,
      message: 'Password copied',
      countdown: 30,
    })
    vi.advanceTimersByTime(4_100)
    expect(toastStore.get().current).toBeNull()
  })

  it('does not let an old timer hide a newer toast', () => {
    vi.useFakeTimers()
    const first = toast.show('First')
    toast.show('Second')
    toast.dismiss(first)
    expect(toastStore.get().current?.message).toBe('Second')
  })
})
