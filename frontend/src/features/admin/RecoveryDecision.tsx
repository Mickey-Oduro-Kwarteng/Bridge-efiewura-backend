/**
 * Approve / Reject for one full recovery. Rejecting asks for a reason (it goes into the email the
 * person gets). Both need a fresh emailed-code check; nobody can decide their own (SELF_APPROVAL).
 */
import { useState } from 'react'
import { Check, X } from 'lucide-react'
import type { AdminRecovery } from '@/api/types'
import { approveRecovery, rejectRecovery } from '@/flows/admin'
import { Button, ConfirmDialog, TextArea } from '@/ui'
import { act } from './act'
import { refreshPendingRecoveries } from './pending-recoveries'

type Props = {
  recovery: AdminRecovery
  /** Buttons on the blue band use white styles. */
  onBlue?: boolean
  onDecided?(): void
  className?: string
}

export function RecoveryDecision({ recovery, onBlue, onDecided, className }: Props) {
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const first = recovery.name.split(/\s+/)[0]

  async function decide(kind: 'approve' | 'reject') {
    setBusy(kind)
    const ok =
      kind === 'approve'
        ? await act(
            () => approveRecovery(recovery.id),
            `Approved. ${first} can now set a new master password.`,
          )
        : await act(
            () => rejectRecovery(recovery.id, reason.trim() || undefined),
            `Rejected. ${first} was emailed.`,
          )
    setBusy(null)
    if (ok !== undefined) {
      setRejecting(false)
      await refreshPendingRecoveries()
      onDecided?.()
    }
  }

  return (
    <div className={className ?? 'flex gap-2'}>
      <Button
        variant={onBlue ? 'onBlue' : 'ghost'}
        size="sm"
        className={onBlue ? 'bg-white/15! text-white! hover:bg-white/25!' : 'text-bad!'}
        disabled={!!busy}
        onClick={() => setRejecting(true)}
      >
        <X />
        Reject
      </Button>
      <Button
        variant={onBlue ? 'onBlue' : 'primary'}
        size="sm"
        loading={busy === 'approve'}
        disabled={!!busy}
        onClick={() => decide('approve')}
      >
        {busy !== 'approve' && <Check />}
        Approve
      </Button>
      <ConfirmDialog
        open={rejecting}
        tone="danger"
        icon={<X />}
        title={`Reject ${first}'s recovery?`}
        description="They'll get an email saying it wasn't approved, with your reason."
        confirmLabel="Reject recovery"
        busy={busy === 'reject'}
        onConfirm={() => decide('reject')}
        onCancel={() => setRejecting(false)}
      >
        <TextArea
          label="Reason (optional)"
          placeholder="e.g. We couldn't reach you by phone. Please call IT on extension 204."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={300}
          className="mb-5 text-left"
        />
      </ConfirmDialog>
    </div>
  )
}
