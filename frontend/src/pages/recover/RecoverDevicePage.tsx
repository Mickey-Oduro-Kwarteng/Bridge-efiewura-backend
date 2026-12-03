/**
 * /recover/device: lost a device, know the master password.
 * Without ?token= it asks for the email; from the emailed link it asks for email + master
 * password (wrong ones count toward the sign-in lockout), then Face ID set-up on this device.
 */
import { useState, type FormEvent } from 'react'
import { ArrowRight, AtSign } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { verifyDeviceRecovery } from '@/flows/recovery'
import { AuthPanel } from '@/layouts'
import { useAction } from '@/lib/use-action'
import { paths } from '@/router/paths'
import { Button, buttonClass, Notice, PasswordField, TextField } from '@/ui'
import { signInError } from '../sign-in/messages'
import { EmailLinkStart } from './EmailLinkStart'

export default function RecoverDevicePage() {
  const token = useSearchParams()[0].get('token')
  return token ? <ConfirmFromLink token={token} /> : <EmailLinkStart mode="device" />
}

function ConfirmFromLink({ token }: { token: string }) {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const verify = useAction(async () => {
    await verifyDeviceRecovery(token, email, password)
    navigate(paths.setupDevice, { replace: true })
  }, signInError)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (email.trim() && password) void verify.run()
  }

  return (
    <AuthPanel
      step={{ current: 1, total: 2, label: 'Lost device' }}
      title="Confirm it's you"
      lead="Enter your email and master password to add this device."
      footer={
        <>
          <span>Forgot the password too?</span>
          <Link to={paths.recoverFull} className={buttonClass({ variant: 'link' })}>
            Ask an admin instead
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-3.5">
        <TextField
          label="Work email"
          icon={<AtSign />}
          size="auth"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoFocus
        />
        <PasswordField
          label="Master password"
          size="auth"
          placeholder="Your master password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {verify.error && <Notice tone="bad">{verify.error}</Notice>}
        <Button type="submit" size="lg" block loading={verify.busy}>
          Continue to Face ID
          {!verify.busy && <ArrowRight />}
        </Button>
      </form>
    </AuthPanel>
  )
}
