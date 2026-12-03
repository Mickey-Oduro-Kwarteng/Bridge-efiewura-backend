/** The side column: strength ring with advice, history, and a quiet note on privacy. */
import { LockKeyhole } from 'lucide-react'
import { relativeTime, shortDate } from '@/lib/time'
import type { ItemHealth } from '@/vault/health'
import type { DecryptedItem } from '@/vault/vault'
import { StrengthRing } from '@/ui'
import { strengthText } from './strength-text'

const label = 'text-muted mb-2.5 text-[12.5px] font-semibold'

export function ItemSide({ item, health }: { item: DecryptedItem; health: ItemHealth }) {
  const s = strengthText(health)
  const changed = item.updatedAt !== item.createdAt
  return (
    <aside className="border-line grid content-start gap-[26px] border-t pt-[26px] md:border-t-0 md:pt-0">
      <div>
        <p className={label}>Strength</p>
        <StrengthRing score={health.score} title={s.title} color={s.color}>
          {s.advice}
        </StrengthRing>
      </div>
      <div>
        <p className={label}>History</p>
        <ol className="before:bg-track relative grid gap-4 pl-[22px] before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-0.5 before:rounded-full">
          {[
            {
              title: 'Last changed',
              when: changed ? relativeTime(item.updatedAt) : 'Not since it was added',
            },
            { title: 'Added to the vault', when: shortDate(item.createdAt) },
          ].map((e, i) => (
            <li
              key={e.title}
              className={`relative before:absolute before:top-[3px] before:-left-[22px] before:size-3 before:rounded-full before:bg-white ${i === 0 ? 'before:shadow-[inset_0_0_0_3px_var(--color-brand)]' : 'before:shadow-[inset_0_0_0_3px_#C9D0E6]'}`}
            >
              <b className="block text-sm font-semibold">{e.title}</b>
              <small className="text-muted text-[12.5px]">{e.when}</small>
            </li>
          ))}
        </ol>
      </div>
      <p className="text-muted flex gap-2.5 text-[12.5px] leading-normal">
        <LockKeyhole aria-hidden="true" className="mt-0.5 size-[15px] flex-none" />
        Only you can read this. It's encrypted on this device before it's saved. Moving it to the
        trash keeps it for 30 days.
      </p>
    </aside>
  )
}
