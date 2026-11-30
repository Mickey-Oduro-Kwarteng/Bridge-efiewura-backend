import { Wifi } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Mark } from '../Mark'
import { matchSite, type Tone } from './match'

const SIZES = {
  md: 'size-10 rounded-control text-base', // 40px: lists and tables
  lg: 'size-16 rounded-[18px] text-[26px]', // 64px: page headers
  xl: 'size-[76px] rounded-[22px] text-[30px]', // the password page
}

const TONES: Record<Tone, string> = {
  0: 'bg-tone-0 text-tone-0-ink',
  1: 'bg-tone-1 text-tone-1-ink',
  2: 'bg-tone-2 text-tone-2-ink',
  3: 'bg-tone-3 text-tone-3-ink',
}

type Props = { url?: string | null; title: string; size?: keyof typeof SIZES; className?: string }

/**
 * A vault item's logo: a known brand's logo, the Bridge mark for the company's own systems,
 * a Wi-Fi icon, or the first letter on a soft colour. All bundled; nothing is fetched.
 */
export function SiteLogo({ url, title, size = 'md', className }: Props) {
  const m = matchSite(url, title)
  const base = cn(
    'grid flex-none place-items-center font-display font-bold',
    SIZES[size],
    className,
  )
  const onWhite = 'bg-white shadow-[inset_0_0_0_1px_var(--color-line)]'

  if (m.kind === 'brand') {
    return (
      <span className={cn(base, onWhite)} title={m.icon.title}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[52%]">
          <path d={m.icon.path} fill={`#${m.icon.hex}`} />
        </svg>
      </span>
    )
  }
  if (m.kind === 'internal') {
    return (
      <span className={cn(base, onWhite, 'text-brand')} title="TheBridge system">
        <Mark className="size-[62%]" />
      </span>
    )
  }
  if (m.kind === 'wifi') {
    return (
      <span className={cn(base, TONES[m.tone])}>
        <Wifi aria-hidden="true" className="size-[48%]" />
      </span>
    )
  }
  return (
    <span className={cn(base, TONES[m.tone])} aria-hidden="true">
      {m.letter}
    </span>
  )
}
