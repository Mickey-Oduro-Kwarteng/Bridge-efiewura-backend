/**
 * Choosing a master password (sign-up, and later recovery and "change password").
 * The rules are only checked here: the password never reaches the server.
 */
import { useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, Info } from 'lucide-react'
import { checkMasterPassword, passwordStrength } from '@/lib/master-password'
import { useSession } from '@/session/hooks'
import { Button, displayScore, Notice, PasswordField, StrengthMeter } from '@/ui'
import { PasswordRules } from './PasswordRules'

type Props = {
  /** Their name and email: the password must not contain them. */
  who: { name?: string; email?: string }
  submitLabel: ReactNode
  onSubmit(password: string): Promise<void>
  busy?: boolean
  error?: string | null
  /** Put the cursor in the first field (off when another field comes first). */
  autoFocus?: boolean
}

export function NewPasswordForm({
  who,
  submitLabel,
  onSubmit,
  busy,
  error,
  autoFocus = true,
}: Props) {
  const { config } = useSession()
  const minLength = config?.minPasswordLength ?? 12
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [tried, setTried] = useState(false)

  const check = checkMasterPassword(password, who, minLength)
  const mismatch = again.length > 0 && again !== password
  const score = displayScore(passwordStrength(password), password.length > 0)

  function submit(e: FormEvent) {
    e.preventDefault()
    setTried(true)
    if (!check.ok || password !== again) return
    void onSubmit(password)
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-3.5">
      <div className="grid gap-2">
        <PasswordField
          label="Master password"
          size="auth"
          autoComplete="new-password"
          placeholder="e.g. Shea-Butter-Lagoon-88"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={tried && !check.ok ? check.messages[0] : undefined}
          autoFocus={autoFocus}
        />
        <StrengthMeter score={score} variant="full" />
      </div>
      <PasswordRules failed={check.failed} typed={password.length > 0} minLength={minLength} />
      <PasswordField
        label="Type it again"
        size="auth"
        autoComplete="new-password"
        value={again}
        onChange={(e) => setAgain(e.target.value)}
        error={
          mismatch || (tried && check.ok && again !== password)
            ? "The two passwords don't match."
            : undefined
        }
      />
      <Notice tone="warn" icon={<Info />}>
        <b>Nobody can reset this for you, not even IT.</b> If you forget it, you can still get back
        in with Face ID on a registered device.
      </Notice>
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" size="lg" block loading={busy}>
        {submitLabel}
        {!busy && <ArrowRight />}
      </Button>
    </form>
  )
}
