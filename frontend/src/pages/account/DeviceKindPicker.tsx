/** Radio cards: which kind of device to add. */
import { Laptop, Smartphone, Usb, type LucideIcon } from 'lucide-react'
import type { DeviceKind } from '@/flows/devices'
import { cn } from '@/lib/cn'

const KINDS: { kind: DeviceKind; icon: LucideIcon; title: string; text: string }[] = [
  {
    kind: 'phone',
    icon: Smartphone,
    title: 'A phone',
    text: 'iPhone or Android: scan a QR code with its camera',
  },
  {
    kind: 'security-key',
    icon: Usb,
    title: 'A security key',
    text: 'A YubiKey or similar, plugged in or tapped',
  },
  {
    kind: 'this-device',
    icon: Laptop,
    title: 'This computer',
    text: 'If it isn’t set up yet: Windows Hello, Touch ID or a PIN',
  },
]

type Props = { value: DeviceKind; onChange(kind: DeviceKind): void }

export function DeviceKindPicker({ value, onChange }: Props) {
  return (
    <div role="radiogroup" aria-label="Kind of device" className="grid gap-2.5">
      {KINDS.map(({ kind, icon: Icon, title, text }) => {
        const on = kind === value
        return (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(kind)}
            className={cn(
              'rounded-tile flex w-full items-center gap-3.5 border bg-white px-4 py-3.5 text-left transition-shadow',
              on ? 'border-brand shadow-focus' : 'border-edge hover:bg-hover',
            )}
          >
            <span className="bg-brand-soft text-brand grid size-[38px] flex-none place-items-center rounded-[11px]">
              <Icon aria-hidden="true" className="size-[18px]" />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block text-[14.5px]">{title}</b>
              <small className="text-muted text-[13px]">{text}</small>
            </span>
            <span
              aria-hidden="true"
              className={cn(
                'size-[18px] flex-none rounded-full',
                on
                  ? 'shadow-[inset_0_0_0_5px_var(--color-brand)]'
                  : 'shadow-[inset_0_0_0_2px_#C9D0E6]',
              )}
            />
          </button>
        )
      })}
    </div>
  )
}
