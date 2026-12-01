/** The audit log's filters and the time periods it offers. */
export type Period = 'day' | 'week' | 'month' | 'all'
export type Filters = { userId: string; event: string; period: Period }
export const NO_FILTERS: Filters = { userId: '', event: '', period: 'week' }

export const PERIODS: { value: Period; label: string }[] = [
  { value: 'day', label: 'Last 24 hours' },
  { value: 'week', label: 'Last 7 days' },
  { value: 'month', label: 'Last 30 days' },
  { value: 'all', label: 'All time' },
]

/** The ISO date a period starts at, or undefined for all time. */
export function periodStart(p: Period, now = Date.now()): string | undefined {
  const days = { day: 1, week: 7, month: 30, all: 0 }[p]
  return days ? new Date(now - days * 86_400_000).toISOString() : undefined
}
