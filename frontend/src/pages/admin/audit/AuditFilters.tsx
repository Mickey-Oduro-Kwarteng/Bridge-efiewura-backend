/** Person, event and time period for the audit log. */
import { useEffect, useState } from 'react'
import { Calendar, ListFilter, UserRound } from 'lucide-react'
import { AUDIT_EVENTS, listStaff } from '@/flows/admin'
import { Button, Select } from '@/ui'
import { NO_FILTERS, PERIODS, type Filters } from './audit-filters'

type Props = { value: Filters; onChange(f: Filters): void }

export function AuditFilters({ value, onChange }: Props) {
  const [people, setPeople] = useState<{ value: string; label: string }[]>([])
  useEffect(() => {
    listStaff({ pageSize: 100 }).then(
      (r) => setPeople(r.items.map((u) => ({ value: u.id, label: u.name }))),
      () => undefined,
    )
  }, [])

  const changed = value.userId || value.event || value.period !== NO_FILTERS.period
  return (
    <div className="flex flex-wrap items-center gap-2.5 px-5 pb-3.5 md:gap-3 md:px-8">
      <Select
        label="Person"
        icon={<UserRound />}
        value={value.userId}
        onChange={(userId) => onChange({ ...value, userId })}
        options={[{ value: '', label: 'Everyone' }, ...people]}
        className="w-full md:w-56"
      />
      <Select
        label="Event"
        icon={<ListFilter />}
        value={value.event}
        onChange={(event) => onChange({ ...value, event })}
        options={[
          { value: '', label: 'All events' },
          ...AUDIT_EVENTS.map((e) => ({ value: e.event, label: e.label })),
        ]}
        className="w-full md:w-64"
      />
      <Select
        label="When"
        icon={<Calendar />}
        value={value.period}
        onChange={(period) => onChange({ ...value, period })}
        options={PERIODS}
        className="w-full md:w-48"
      />
      {changed && (
        <Button variant="ghost" size="sm" onClick={() => onChange(NO_FILTERS)}>
          Clear
        </Button>
      )}
    </div>
  )
}
