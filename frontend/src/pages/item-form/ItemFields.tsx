/** The five fields of a password: name, website, username, password (with strength), notes. */
import { Globe, Type, UserRound } from 'lucide-react'
import type { VaultItemData } from '@/crypto/vault-item'
import { passwordStrength } from '@/lib/master-password'
import { displayScore, PasswordField, StrengthMeter, TextArea, TextField } from '@/ui'

type Props = {
  data: VaultItemData
  onChange(patch: Partial<VaultItemData>): void
  nameError?: string
  /** Other logins that already use this password. */
  reusedWith: string[]
}

export function ItemFields({ data, onChange, nameError, reusedWith }: Props) {
  const score = displayScore(passwordStrength(data.password), data.password.length > 0)
  return (
    <div className="grid max-w-[680px] content-start gap-[18px] px-5 pb-5 md:px-8 md:pt-[26px] md:pb-10">
      <TextField
        label="Name"
        icon={<Type />}
        placeholder="e.g. AWS console"
        value={data.site}
        onChange={(e) => onChange({ site: e.target.value })}
        error={nameError}
        maxLength={200}
        autoFocus={!data.site}
      />
      <TextField
        label="Website"
        icon={<Globe />}
        placeholder="https://"
        inputMode="url"
        autoComplete="off"
        value={data.url}
        onChange={(e) => onChange({ url: e.target.value })}
        maxLength={2000}
      />
      <TextField
        label="Username or email"
        icon={<UserRound />}
        autoComplete="off"
        value={data.username}
        onChange={(e) => onChange({ username: e.target.value })}
        maxLength={500}
      />
      <div className="grid gap-2">
        <PasswordField
          label="Password"
          autoComplete="new-password"
          placeholder="Type one, or use the suggestion"
          value={data.password}
          onChange={(e) => onChange({ password: e.target.value })}
          hint={
            reusedWith.length
              ? `Heads up: ${reusedWith.join(', ')} already uses this password.`
              : undefined
          }
          maxLength={1000}
        />
        <StrengthMeter score={score} />
      </div>
      <TextArea
        label={
          <>
            Notes <span className="text-muted font-normal">(optional)</span>
          </>
        }
        placeholder="Anything that helps, like where the MFA codes go"
        value={data.notes}
        onChange={(e) => onChange({ notes: e.target.value })}
        rows={3}
        maxLength={10_000}
      />
    </div>
  )
}
