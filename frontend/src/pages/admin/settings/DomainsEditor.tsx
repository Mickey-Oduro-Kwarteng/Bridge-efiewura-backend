/** Sign-up domains as removable chips, plus an "Add a domain" field. 1 to 10 domains. */
import { useState, type FormEvent } from 'react'
import { AtSign, Plus, X } from 'lucide-react'
import { Button, InputBox } from '@/ui'

const DOMAIN = /^[a-z0-9.-]+\.[a-z]{2,}$/
const MAX = 10

type Props = { value: string[]; onChange(domains: string[]): void }

export function DomainsEditor({ value, onChange }: Props) {
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)

  function add(e?: FormEvent) {
    e?.preventDefault()
    const d = draft.trim().toLowerCase().replace(/^@/, '')
    if (!DOMAIN.test(d)) return setError('That doesn’t look like a domain, e.g. thebridge.com.')
    if (value.includes(d)) return setError('That domain is already on the list.')
    if (value.length >= MAX) return setError(`Up to ${MAX} domains.`)
    onChange([...value, d])
    setDraft('')
    setError(null)
  }

  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-2" aria-label="Allowed domains">
        {value.map((d) => (
          <li
            key={d}
            className="bg-brand-soft text-brand inline-flex h-8 items-center gap-1.5 rounded-[9px] pr-1.5 pl-3 text-[13.5px] font-semibold"
          >
            {d}
            <button
              type="button"
              aria-label={`Remove ${d}`}
              disabled={value.length <= 1}
              title={value.length <= 1 ? 'Keep at least one domain' : `Remove ${d}`}
              onClick={() => onChange(value.filter((x) => x !== d))}
              className="grid size-[22px] place-items-center rounded-md hover:bg-white disabled:opacity-40"
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2.5">
        <InputBox icon={<AtSign />} size="sm" className="h-10! w-full md:w-60" invalid={!!error}>
          <input
            aria-label="Add a domain"
            placeholder="Add a domain"
            value={draft}
            onChange={(e) => (setDraft(e.target.value), setError(null))}
            onKeyDown={(e) => e.key === 'Enter' && add(e)}
          />
        </InputBox>
        <Button variant="secondary" size="sm" onClick={() => add()} disabled={!draft.trim()}>
          <Plus />
          Add
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-bad mt-2 text-[12.5px] font-medium">
          {error}
        </p>
      )}
    </div>
  )
}
