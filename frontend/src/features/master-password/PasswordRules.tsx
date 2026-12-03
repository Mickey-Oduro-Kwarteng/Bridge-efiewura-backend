import { Check } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { PasswordRule } from '@/lib/master-password'

const LABELS: Record<PasswordRule, (min: number) => string> = {
  length: (min) => `${min}+ characters`,
  personal: () => 'Not your name or email',
  common: () => 'No common words',
}

type Props = { failed: PasswordRule[]; typed: boolean; minLength: number }

/** The three master-password rules as chips that turn green as each is met. */
export function PasswordRules({ failed, typed, minLength }: Props) {
  const rules: PasswordRule[] = ['length', 'personal', 'common']
  return (
    <ul className="flex flex-wrap gap-1.5 md:gap-2" aria-label="Password rules">
      {rules.map((r) => {
        const ok = typed && !failed.includes(r)
        return (
          <li
            key={r}
            className={cn(
              'inline-flex h-[26px] items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold transition-colors duration-200 md:h-7 md:text-[12.5px]',
              ok ? 'bg-ok-soft text-ok' : 'bg-field text-muted',
            )}
          >
            <Check aria-hidden="true" className="size-[13px]" />
            {LABELS[r](minLength)}
            <span className="sr-only">{ok ? ': done' : ': not yet'}</span>
          </li>
        )
      })}
    </ul>
  )
}
