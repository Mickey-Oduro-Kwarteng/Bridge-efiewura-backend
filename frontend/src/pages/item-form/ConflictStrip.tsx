/**
 * Someone saved this password on another device while it was being edited (VAULT_CONFLICT).
 * The backend doesn't record which device, so we only say when, and what each side changed.
 */
import { Check, GitCompareArrows } from 'lucide-react'
import type { VaultItemData } from '@/crypto/vault-item'
import { relativeTime } from '@/lib/time'
import { changedFields, describeFields } from '@/vault/diff'
import type { VaultConflictError } from '@/vault/vault'
import { Button } from '@/ui'

type Props = {
  conflict: VaultConflictError
  /** The version this edit started from. */
  base: VaultItemData
  mine: VaultItemData
  busy?: boolean
  onKeepMine(): void
  onUseTheirs(): void
}

export function ConflictStrip({ conflict, base, mine, busy, onKeepMine, onUseTheirs }: Props) {
  const theirs = conflict.latest.data
  return (
    <div
      role="alert"
      className="animate-drop border-brand mx-5 mb-4 flex flex-wrap gap-3.5 rounded-2xl border bg-white px-[18px] py-4 md:mx-8 md:mb-[18px] md:flex-nowrap"
    >
      <span
        className="text-brand bg-brand-soft rounded-control grid size-10 flex-none place-items-center"
        aria-hidden="true"
      >
        <GitCompareArrows className="size-[19px]" />
      </span>
      <div className="min-w-0 flex-[1_1_calc(100%-56px)] md:flex-1">
        <b className="text-brand text-[14.5px]">This password was changed on another device</b>
        <p className="text-ink-2 mt-[3px] mb-2.5 text-[13.5px] leading-normal">
          {theirs
            ? `Someone saved a newer version ${relativeTime(conflict.latest.updatedAt)}, while you were editing. Which version should be kept?`
            : 'The newer version can’t be read here. You can still save yours over it.'}
        </p>
        {theirs && (
          <div className="flex flex-wrap gap-2.5 text-[13px]">
            <div className="border-edge rounded-[10px] border bg-white px-3 py-2">
              <small className="text-muted mb-0.5 block text-[11.5px]">Theirs changed</small>
              {describeFields(changedFields(base, theirs))}
            </div>
            <div className="border-edge rounded-[10px] border bg-white px-3 py-2">
              <small className="text-muted mb-0.5 block text-[11.5px]">Yours changed</small>
              {describeFields(changedFields(base, mine))}
            </div>
          </div>
        )}
      </div>
      <div className="flex w-full items-center gap-2 self-center md:ml-auto md:w-auto">
        {theirs && (
          <Button
            variant="secondary"
            size="sm"
            className="flex-1 md:flex-none"
            disabled={busy}
            onClick={onUseTheirs}
          >
            Use theirs
          </Button>
        )}
        <Button size="sm" className="flex-1 md:flex-none" loading={busy} onClick={onKeepMine}>
          {!busy && <Check />}
          Keep mine
        </Button>
      </div>
    </div>
  )
}
