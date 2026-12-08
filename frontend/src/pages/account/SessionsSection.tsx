/** Where you're signed in (browser + IP only: the backend has no location), end one or all. */
import { useEffect, useState } from 'react'
import { LogOut, Monitor, Smartphone } from 'lucide-react'
import type { SessionRow } from '@/api/types'
import { endSession, listSessions } from '@/flows/account'
import { SettingsLine, SettingsRow } from '@/layouts/app/SettingsRow'
import { errorMessage } from '@/lib/error-message'
import { relativeTime } from '@/lib/time'
import { describeUserAgent } from '@/lib/user-agent'
import { SignOutDialog } from '@/features/sign-out/SignOutDialog'
import { signOutEverywhere } from '@/session/session'
import { Button, Chip, ConfirmDialog, ErrorState, Spinner, toast } from '@/ui'

export function SessionsSection() {
  const [rows, setRows] = useState<SessionRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [ending, setEnding] = useState<string | null>(null)
  const [confirmThis, setConfirmThis] = useState(false)
  const [confirmAll, setConfirmAll] = useState(false)
  const [allBusy, setAllBusy] = useState(false)

  useEffect(() => {
    listSessions().then(setRows, () => setFailed(true))
  }, [])

  async function end(id: string) {
    setEnding(id)
    try {
      await endSession(id)
      setRows((r) => r?.filter((s) => s.id !== id) ?? null)
      toast.show('Session ended')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setEnding(null)
    }
  }

  async function endAll() {
    setAllBusy(true)
    try {
      await signOutEverywhere() // signs this browser out too; the route guard takes over
    } catch (e) {
      toast.error(errorMessage(e))
      setAllBusy(false)
      setConfirmAll(false)
    }
  }

  return (
    <SettingsRow title="Where you're signed in" description="End any session you don't recognise.">
      {failed && <ErrorState title="Couldn't load your sessions" className="py-4!" />}
      {!rows && !failed && <Spinner />}
      {rows?.map((s) => {
        const ua = describeUserAgent(s.userAgent as string | null)
        const seen = s.current ? 'active now' : relativeTime(s.lastSeenAt)
        return (
          <SettingsLine
            key={s.id}
            icon={ua.mobile ? <Smartphone /> : <Monitor />}
            title={ua.label}
            detail={[s.ip, seen].filter(Boolean).join(' · ')}
          >
            {s.current ? (
              <Chip tone="ok">This device</Chip>
            ) : (
              <Button variant="ghost" size="sm" loading={ending === s.id} onClick={() => end(s.id)}>
                End
              </Button>
            )}
          </SettingsLine>
        )
      })}
      {rows && (
        <div className="mt-2.5 -ml-3 flex flex-wrap gap-1">
          {/* Phones get a full-width button at the bottom of the page instead. */}
          <Button
            variant="ghost"
            size="sm"
            className="max-md:hidden!"
            onClick={() => setConfirmThis(true)}
          >
            <LogOut />
            Sign out of this device
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-bad!"
            onClick={() => setConfirmAll(true)}
          >
            <LogOut />
            Sign out everywhere
          </Button>
        </div>
      )}
      <SignOutDialog open={confirmThis} onCancel={() => setConfirmThis(false)} />
      <ConfirmDialog
        open={confirmAll}
        tone="danger"
        icon={<LogOut />}
        title="Sign out everywhere?"
        description="Every device and browser is signed out, including this one. Your saved passwords stay as they are."
        confirmLabel="Sign out everywhere"
        busy={allBusy}
        onConfirm={endAll}
        onCancel={() => setConfirmAll(false)}
      />
    </SettingsRow>
  )
}
