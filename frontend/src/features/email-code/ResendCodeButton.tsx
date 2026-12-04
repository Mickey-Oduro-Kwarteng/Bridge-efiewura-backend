/** "Send a new code", disabled with a countdown until the server allows another. */
import { RotateCw } from 'lucide-react'
import { formatClock } from '@/lib/time'
import { Button } from '@/ui'
import { useResendTimer } from './use-resend-timer'

type Props = {
  sentAt: number
  waitSeconds: number
  busy?: boolean
  disabled?: boolean
  onResend(): void
}

export function ResendCodeButton({ sentAt, waitSeconds, busy, disabled, onResend }: Props) {
  const left = useResendTimer(sentAt, waitSeconds)
  return (
    <Button variant="ghost" block disabled={disabled || left > 0} loading={busy} onClick={onResend}>
      {!busy && <RotateCw />}
      {left > 0 ? `Send a new code in ${formatClock(left * 1000)}` : 'Send a new code'}
    </Button>
  )
}
