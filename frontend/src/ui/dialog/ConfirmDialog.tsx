import type { ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Button } from '../button/Button'
import { BigIcon } from '../feedback/BigIcon'
import { Dialog } from './Dialog'

type Props = {
  open: boolean
  title: string
  description: ReactNode
  confirmLabel: string
  cancelLabel?: string
  /** 'danger' for things that can't be undone (delete for good, disable an account). */
  tone?: 'danger' | 'default'
  busy?: boolean
  icon?: ReactNode
  onConfirm(): void
  onCancel(): void
  children?: ReactNode
}

/** "Are you sure?" with one confirm and one cancel. */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'default',
  busy,
  icon,
  onConfirm,
  onCancel,
  children,
}: Props) {
  const danger = tone === 'danger'
  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onCancel}
      title={title}
      description={description}
      media={
        <BigIcon
          tone={danger ? 'bad' : 'brand'}
          className="size-16! rounded-[20px]! [&_svg]:size-7!"
        >
          {icon ?? <TriangleAlert />}
        </BigIcon>
      }
      actions={
        <>
          <Button
            size="lg"
            block
            variant="primary"
            className={danger ? 'bg-bad! shadow-none!' : undefined}
            loading={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
          <Button variant="ghost" block onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  )
}
