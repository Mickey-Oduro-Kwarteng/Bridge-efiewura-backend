import { useEffect, useId, useRef, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

type Props = {
  open: boolean
  /** Esc, a click on the backdrop, or a close button. Omit to make the dialog undismissable. */
  onClose?: () => void
  title: ReactNode
  description?: ReactNode
  /** Above the title: a BigIcon… */
  media?: ReactNode
  /** Buttons, stacked full width. */
  actions?: ReactNode
  children?: ReactNode
  className?: string
}

/**
 * A centred modal built on <dialog>: the browser traps focus, Esc closes it, and the page
 * behind can't be clicked or read by screen readers.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  media,
  actions,
  children,
  className,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descId = useId()

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault() // React decides; the dialog closes when `open` turns false
        onClose?.()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.() // the backdrop
      }}
      className={cn(
        // text-ink and whitespace-normal: a <dialog> still inherits from wherever it sits (the
        // sidebar is white, no-wrap text), even though it shows on top of the page.
        'text-ink m-auto w-[min(420px,calc(100%-40px))] max-w-none overflow-visible bg-transparent p-0 whitespace-normal',
        'open:backdrop:animate-fade backdrop:bg-[rgb(4_6_26/0.45)]',
      )}
    >
      {open && (
        <div
          className={cn(
            'animate-rise rounded-modal border-edge shadow-panel border bg-white p-[30px] text-center',
            className,
          )}
        >
          {media}
          <h2
            id={titleId}
            className="font-display mt-4 mb-1.5 text-[23px] font-extrabold tracking-[-0.3px]"
          >
            {title}
          </h2>
          {description && (
            <p id={descId} className="text-ink-2 mb-[22px] text-[14.5px] leading-normal">
              {description}
            </p>
          )}
          {children}
          {actions && <div className="grid gap-2">{actions}</div>}
        </div>
      )}
    </dialog>
  )
}
