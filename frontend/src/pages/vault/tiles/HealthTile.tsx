/** Password health: a split bar (strong / weak / reused) and a way to review the problems. */
import { ArrowRight, Cpu } from 'lucide-react'
import type { HealthSummary } from '@/vault/health'
import { Button } from '@/ui'

type Props = { summary: HealthSummary; onReview(): void }

export function HealthTile({ summary, onReview }: Props) {
  const parts = [
    { n: summary.strong, color: 'var(--color-ok)', label: 'strong' },
    { n: summary.weak, color: 'var(--color-warn)', label: 'weak' },
    { n: summary.reused, color: 'var(--color-bad)', label: 'reused' },
  ]
  const total = parts.reduce((s, p) => s + p.n, 0)

  return (
    <section className="border-line relative border-b px-5 py-4 md:border-b-0 md:bg-[linear-gradient(90deg,rgba(35,55,224,0.10)_0%,rgba(35,55,224,0)_45%)] md:px-6 md:py-[22px]">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold whitespace-nowrap">Password health</h3>
        <span className="text-muted inline-flex items-center gap-1.5 text-xs whitespace-nowrap">
          <Cpu aria-hidden="true" className="size-3.5" />
          On this device
        </span>
      </div>
      <div className="my-4 flex h-2.5 gap-[3px] md:mt-4 md:mb-3" aria-hidden="true">
        {total === 0 ? (
          <i className="bg-track flex-1 rounded-full" />
        ) : (
          parts
            .filter((p) => p.n > 0)
            .map((p) => (
              <i
                key={p.label}
                className="rounded-full"
                style={{ flex: p.n, background: p.color }}
              />
            ))
        )}
      </div>
      <p className="text-ink-2 flex flex-wrap gap-3.5 text-[12.5px]">
        {parts.map((p) => (
          <span
            key={p.label}
            className="inline-flex items-center gap-1.5"
            style={{ color: p.color }}
          >
            <i className="size-2 rounded-full bg-current" aria-hidden="true" />
            {p.n} {p.label}
          </span>
        ))}
      </p>
      {summary.attention > 0 ? (
        <Button variant="secondary" size="sm" className="mt-3.5" onClick={onReview}>
          Review {summary.attention} {summary.attention === 1 ? 'password' : 'passwords'}
          <ArrowRight />
        </Button>
      ) : (
        <p className="text-ok mt-3.5 text-[13px] font-medium">Nothing to fix. Nice.</p>
      )}
    </section>
  )
}
