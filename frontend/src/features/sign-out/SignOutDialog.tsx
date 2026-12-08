import { useState } from 'react'
import { LogOut } from 'lucide-react'
import { signOut } from '@/session/session'
import { ConfirmDialog } from '@/ui'

/**
 * "Sign out of this device?" Shared by the sidebar, the sessions list and the phone's account
 * page. Only this browser is signed out; the route guard takes over once it is.
 */
export function SignOutDialog({ open, onCancel }: { open: boolean; onCancel(): void }) {
  const [busy, setBusy] = useState(false)

  async function confirm() {
    setBusy(true)
    await signOut('signed-out') // never throws: a session already gone on the server is fine
  }

  return (
    <ConfirmDialog
      open={open}
      icon={<LogOut />}
      title="Sign out of this device?"
      description="To sign back in here you'll need your master password and a code we email you. Your other devices stay signed in."
      confirmLabel="Sign out"
      busy={busy}
      onConfirm={confirm}
      onCancel={onCancel}
    />
  )
}
