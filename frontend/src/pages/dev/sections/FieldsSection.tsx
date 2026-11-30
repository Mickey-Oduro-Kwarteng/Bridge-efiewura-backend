import { useState } from 'react'
import { AtSign, Search } from 'lucide-react'
import { passwordStrength } from '@/lib/master-password'
import { displayScore, PasswordField, StrengthMeter, TextArea, TextField } from '@/ui'
import { Section } from '../Section'

export function FieldsSection() {
  const [pw, setPw] = useState('')
  const score = displayScore(passwordStrength(pw), pw.length > 0)
  return (
    <Section
      title="Fields"
      note="Labels, hints and errors are linked for screen readers. The focus ring is on the box."
    >
      <div className="grid max-w-[520px] gap-4">
        <TextField
          label="Work email"
          icon={<AtSign />}
          placeholder="name@thebridge.com"
          type="email"
          autoComplete="off"
        />
        <PasswordField
          label="Master password"
          autoComplete="new-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          hint="Type to see the strength meter."
        />
        <StrengthMeter score={score} variant="full" />
        <StrengthMeter score={score} />
        <TextField
          label="Work email"
          icon={<AtSign />}
          defaultValue="ama.owusu@gmail.com"
          error="Use your TheBridge work email."
        />
        <TextField label="Search" icon={<Search />} placeholder="Search passwords" size="sm" />
        <TextArea
          label="Notes"
          placeholder="Anything that helps: recovery codes are in the safe…"
        />
      </div>
    </Section>
  )
}
