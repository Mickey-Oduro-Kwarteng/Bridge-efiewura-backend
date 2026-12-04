/** The blue tile: a greeting and the vault's numbers. */
import { useEffect, useState } from 'react'
import { LogoBars } from '@/brand'
import { listSessions } from '@/flows/account'
import { clockTime, greeting } from '@/lib/time'
import { describeUserAgent } from '@/lib/user-agent'
import { useSession } from '@/session/hooks'

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div>
      <div className="font-display text-[26px] leading-none font-extrabold">{value}</div>
      <span className="text-[13px] text-white/72">{label}</span>
    </div>
  )
}

export function HeroTile({ count }: { count: number }) {
  const { user, unlockedAt } = useSession()
  const [sessions, setSessions] = useState<number | null>(null)
  useEffect(() => {
    let live = true
    listSessions().then(
      (list) => live && setSessions(list.length),
      () => undefined, // the number is a nicety; leave "–"
    )
    return () => {
      live = false
    }
  }, [])
  const first = user?.name.split(/\s+/)[0] ?? ''
  const browser = describeUserAgent(navigator.userAgent).browser

  return (
    <section className="relative overflow-hidden bg-[linear-gradient(110deg,#020887_0%,#0C19A8_62%,#2337E0_100%)] px-5 py-4 text-white md:px-6 md:py-[22px]">
      <LogoBars
        from="#fff"
        to="#fff"
        className="pointer-events-none absolute -top-[70px] -right-[70px] w-[260px] opacity-16"
      />
      <div className="relative">
        <p className="text-[13px] text-white/72">{greeting()}</p>
        <h2 className="font-display mt-0.5 mb-4 text-[26px] leading-[1.15] font-extrabold tracking-[-0.5px]">
          {first ? `${first}, your vault is open` : 'Your vault is open'}
        </h2>
        <div className="flex flex-wrap gap-6">
          <Stat value={count} label={count === 1 ? 'password' : 'passwords'} />
          <Stat value={sessions ?? '–'} label={sessions === 1 ? 'session' : 'sessions'} />
          {unlockedAt && <Stat value={clockTime(unlockedAt)} label={`signed in · ${browser}`} />}
        </div>
      </div>
    </section>
  )
}
