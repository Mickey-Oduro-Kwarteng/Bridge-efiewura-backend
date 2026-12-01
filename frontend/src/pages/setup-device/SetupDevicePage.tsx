/**
 * /setup-device: name this device and register its passkey (after sign-up, and later after
 * lost-device or full recovery). The passkey also keeps a locked backup of the vault key, which
 * is what makes "Forgot password? Use Face ID" work. Then the vault opens.
 */
import { useState, type FormEvent } from 'react'
import { Fingerprint, Laptop, Smartphone } from 'lucide-react'
import { Link } from 'react-router'
import { isApiError } from '@/api/errors'
import { suggestDeviceName } from '@/flows/devices'
import { finishSignup } from '@/flows/sign-up'
import { AuthPanel } from '@/layouts'
import { useAction } from '@/lib/use-action'
import { paths } from '@/router/paths'
import { useSession } from '@/session/hooks'
import { Button, buttonClass, Notice, ScanBadge, TextField, toast } from '@/ui'

export default function SetupDevicePage() {
  const { user } = useSession()
  const [name, setName] = useState(suggestDeviceName)
  const [tried, setTried] = useState(false)
  const action = useAction(async (preferPhone: boolean) => {
    const device = await finishSignup(name.trim(), { preferPhone })
    // The route guard opens the vault now; say what happened on the way.
    if (device.hasRecoveryBackup) toast.show('Face ID is set up. Your vault is ready.')
    else
      toast.show(
        "Face ID is set up. This device can't reset a forgotten password; add another device later.",
        { durationMs: 8_000 },
      )
  })
  const nameError = !name.trim()
    ? 'Give this device a name.'
    : name.trim().length > 60
      ? 'Keep it under 60 characters.'
      : undefined
  const expired = isApiError(action.failure, 'NOT_SIGNED_IN')

  function go(preferPhone: boolean) {
    setTried(true)
    if (!nameError) void action.run(preferPhone)
  }

  return (
    <AuthPanel
      centered
      // Recovery has no step bar: it's the last step of a different journey.
      step={user ? { current: 3, total: 3, label: 'Face ID' } : undefined}
      media={<ScanBadge active={!action.busy} className="mt-1.5" />}
      title="Set up Face ID on this device"
      lead="You'll use it with your master password every time you sign in."
      footer={
        <button
          type="button"
          disabled={action.busy}
          onClick={() => go(true)}
          className={buttonClass({ variant: 'link' }, 'gap-1.5')}
        >
          <Smartphone />
          Use my phone instead
        </button>
      }
    >
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          go(false)
        }}
        noValidate
        className="grid gap-3.5 text-left"
      >
        <TextField
          label="Name this device"
          icon={<Laptop />}
          size="auth"
          value={name}
          onChange={(e) => setName(e.target.value)}
          hint="So you can tell your devices apart later."
          error={tried ? nameError : undefined}
          maxLength={80}
        />
        {action.error && (
          <Notice tone="bad">
            {expired ? 'This took too long and the set-up session ended.' : action.error}
            {expired && (
              <Link to={paths.signIn} className={buttonClass({ variant: 'link' }, 'ml-1')}>
                Sign in
              </Link>
            )}
          </Notice>
        )}
        <Button type="submit" size="lg" block loading={action.busy}>
          {!action.busy && <Fingerprint />}
          {action.busy ? 'Waiting for Face ID…' : 'Set up Face ID'}
        </Button>
      </form>
    </AuthPanel>
  )
}
