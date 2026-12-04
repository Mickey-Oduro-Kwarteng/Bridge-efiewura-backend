import { useState } from 'react'
import { AtSign, Search } from 'lucide-react'
import { passwordStrength } from '@/lib/master-password'
import {
  CodeField,
  displayScore,
  PasswordField,
  StrengthMeter,
  TextArea,
  TextField,
  toast,
} from '@/ui'
import { Section } from '../Section'

export function FieldsSection() {
  const [pw, setPw] = useState('')
  const [code, setCode] = useState('')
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
        <CodeField
          label="Sign-in code"
          value={code}
          onChange={setCode}
          onComplete={(c) => toast.show(`Code ${c} complete`)}
          hint="Type or paste 6 digits. It submits by itself."
        />
        <CodeField
          label="Sign-in code"
          value="0429"
          onChange={() => undefined}
          error="That code is not right. 3 tries left."
        />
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
