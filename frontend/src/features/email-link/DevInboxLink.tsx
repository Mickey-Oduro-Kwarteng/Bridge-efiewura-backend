/**
 * DEVELOPMENT ONLY: opens the newest link the backend "emailed" to this address, from the dev
 * inbox (the mock, or a local backend with DEV_INBOX=true). Not rendered in production builds.
 */
import { useState } from 'react'
import { MailOpen } from 'lucide-react'
import { useNavigate } from 'react-router'
import { api } from '@/api/endpoints'
import { Button } from '@/ui'

/** `linkPath`: open the newest link to this page (e.g. /recover/full), not just any emailed link. */
export function DevInboxLink({ email, linkPath }: { email: string; linkPath?: string }) {
  const navigate = useNavigate()
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!import.meta.env.DEV) return null

  async function open() {
    setBusy(true)
    setNote(null)
    try {
      const mails = await api.system.devInbox() // newest first
      const links = mails
        .filter((m) => m.to.toLowerCase() === email.toLowerCase())
        .map((m) => m.text.match(/https?:\/\/\S+token=\S+/)?.[0])
        .filter((l): l is string => !!l)
      const link = links.find((l) => !linkPath || new URL(l).pathname === linkPath)
      if (!link) return setNote('No email for this address yet.')
      const url = new URL(link)
      navigate(url.pathname + url.search)
    } catch {
      setNote('The dev inbox is off (backend needs DEV_INBOX=true).')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-control mt-3 grid justify-items-center gap-1.5 border border-dashed border-[#C9D0E6] p-2.5">
      <Button variant="ghost" size="sm" onClick={open} loading={busy}>
        {!busy && <MailOpen />}
        Open the email (development only)
      </Button>
      {note && <p className="text-muted text-xs">{note}</p>}
    </div>
  )
}
