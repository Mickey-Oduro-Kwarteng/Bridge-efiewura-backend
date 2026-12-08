import { useState } from 'react'
import { LogOut } from 'lucide-react'
import { SignOutDialog } from '@/features/sign-out/SignOutDialog'
import { Button } from '@/ui'

/** Phone only (no sidebar there): a full-width "Sign out" at the foot of the account page. */
export function PhoneSignOut() {
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="border-line border-t pt-5 pb-2 md:hidden">
      <Button variant="secondary" size="lg" block onClick={() => setConfirm(true)}>
        <LogOut />
        Sign out
      </Button>
      <SignOutDialog open={confirm} onCancel={() => setConfirm(false)} />
    </div>
  )
}
