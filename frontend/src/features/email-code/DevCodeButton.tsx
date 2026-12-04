/**
 * DEVELOPMENT ONLY: fills in the newest code the backend "emailed" to this address, from the dev
 * inbox (the mock, or a local backend with DEV_INBOX=true). Not rendered in production builds.
 */
import { useState } from 'react'
import { MailOpen } from 'lucide-react'
import { api } from '@/api/endpoints'
import { Button } from '@/ui'

export function DevCodeButton({ email, onCode }: { email: string; onCode(code: string): void }) {
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!import.meta.env.DEV) return null

  async function fill() {
    setBusy(true)
    setNote(null)
    try {
      const mails = await api.system.devInbox() // newest first
      const code = mails
        .filter((m) => m.to.toLowerCase() === email.toLowerCase())
        .map((m) => m.text.match(/^\s+(\d{6})\s*$/m)?.[1])
        .find(Boolean)
      if (code) onCode(code)
      else setNote('No code for this address yet.')
    } catch {
      setNote('The dev inbox is off (backend needs DEV_INBOX=true).')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-control grid justify-items-center gap-1 border border-dashed border-[#C9D0E6] p-1.5">
      <Button variant="ghost" size="sm" onClick={fill} loading={busy}>
        {!busy && <MailOpen />}
        Fill in the code (development only)
      </Button>
      {note && <p className="text-muted text-xs">{note}</p>}
    </div>
  )
}
