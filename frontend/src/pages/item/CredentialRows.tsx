/** Sign-in details: username, password (hidden until shown) and website, each with its action. */
import { useState, type ReactNode } from 'react'
import { ArrowUpRight, Copy, Eye, EyeOff, Globe, KeyRound, UserRound } from 'lucide-react'
import type { VaultItemData } from '@/crypto/vault-item'
import { copyToClipboard } from '@/features/clipboard/copy'
import { cn } from '@/lib/cn'
import { displayUrl, safeHref } from '@/lib/url'
import type { Score } from '@/ui'

const PILL =
  'inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[10px] border border-edge bg-white text-[13px] font-semibold text-ink-2 transition-colors hover:border-[#D5DBF5] hover:bg-brand-tint hover:text-brand w-[38px] md:w-auto md:px-3 [&_svg]:size-[15px]'

function Pill({
  icon,
  label,
  ...rest
}: { icon: ReactNode; label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={PILL} aria-label={label} title={label} {...rest}>
      {icon}
      <span className="hidden md:inline">{label.split(' ')[0]}</span>
    </button>
  )
}

function Row({
  icon,
  label,
  children,
  actions,
}: {
  icon: ReactNode
  label: string
  children: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="not-first:border-line grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3.5 px-5 py-3.5 transition-colors not-first:border-t hover:bg-[#FAFBFF] md:px-[18px] md:py-4">
      <span
        className="rounded-control grid size-10 place-items-center bg-[#F1F3FB] text-[#4A5280] [&_svg]:size-[18px]"
        aria-hidden="true"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <span className="text-muted mb-[3px] block text-xs font-medium">{label}</span>
        {children}
      </div>
      <div className="flex gap-1.5">{actions}</div>
    </div>
  )
}

export function CredentialRows({
  data,
  score,
  strength,
}: {
  data: VaultItemData
  score: Score
  /** Colour and words for the meter, the same as the strength ring. */
  strength: { title: string; color: string }
}) {
  const [shown, setShown] = useState(false)
  const href = safeHref(data.url)
  const value = 'block truncate text-base font-semibold'

  return (
    <div className="-mx-5 overflow-hidden border-y border-[#E6E9F4] bg-white md:mx-0 md:rounded-[18px] md:border">
      <Row
        icon={<UserRound />}
        label="Username"
        actions={
          data.username && (
            <Pill
              icon={<Copy />}
              label="Copy username"
              onClick={() => copyToClipboard(data.username, 'Username', { secret: false })}
            />
          )
        }
      >
        <span className={value}>
          {data.username || <span className="text-muted font-medium">None saved</span>}
        </span>
      </Row>
      <Row
        icon={<KeyRound />}
        label="Password"
        actions={
          data.password && (
            <>
              <Pill
                icon={shown ? <EyeOff /> : <Eye />}
                label={shown ? 'Hide password' : 'Show password'}
                aria-pressed={shown}
                onClick={() => setShown((s) => !s)}
              />
              <Pill
                icon={<Copy />}
                label="Copy password"
                onClick={() => copyToClipboard(data.password, 'Password')}
              />
            </>
          )
        }
      >
        {data.password ? (
          <>
            <span
              className={cn(
                value,
                'font-mono font-medium',
                shown ? 'tracking-[0.5px]' : 'tracking-[1.5px]',
              )}
            >
              {shown ? data.password : '••••••••••••••'}
            </span>
            <span className="text-muted mt-2 flex items-center gap-2 text-xs whitespace-nowrap">
              <span className="flex gap-[3px]" aria-hidden="true">
                {[1, 2, 3, 4].map((n) => (
                  <i
                    key={n}
                    className="h-1 w-[22px] rounded-full"
                    style={{
                      background: n <= score ? strength.color : 'var(--color-track)',
                    }}
                  />
                ))}
              </span>
              {strength.title}
            </span>
          </>
        ) : (
          <span className="text-muted font-medium">None saved</span>
        )}
      </Row>
      <Row
        icon={<Globe />}
        label="Website"
        actions={
          href && (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className={PILL}
              aria-label="Open website"
              title="Open website"
            >
              <ArrowUpRight />
              <span className="hidden md:inline">Open</span>
            </a>
          )
        }
      >
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(value, 'text-brand font-medium')}
          >
            {displayUrl(data.url)}
          </a>
        ) : (
          <span className="text-muted font-medium">{data.url || 'None saved'}</span>
        )}
      </Row>
    </div>
  )
}
