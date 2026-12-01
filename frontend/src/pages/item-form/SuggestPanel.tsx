/** The side panel of the form: a strong password ready to use, and what to know. */
import { useState } from 'react'
import { CornerDownLeft, Copy, History, LockKeyhole, RefreshCw } from 'lucide-react'
import { generatePassword } from '@/lib/generator'
import { Button } from '@/ui'
import { loadGeneratorOptions } from '@/features/generator/options'

type Props = { editing: boolean; onUse(password: string): void }

function Info({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="text-ink-2 [&_svg]:text-brand flex gap-3 text-[13.5px] leading-normal [&_svg]:mt-0.5 [&_svg]:size-[18px] [&_svg]:flex-none">
      {icon}
      <span>{children}</span>
    </p>
  )
}

export function SuggestPanel({ editing, onUse }: Props) {
  const [suggestion, setSuggestion] = useState(() => generatePassword(loadGeneratorOptions()))
  return (
    <aside className="border-line grid content-start gap-[22px] border-t px-5 pt-5 pb-8 md:border-t-0 md:border-l md:px-7 md:py-[26px]">
      <div className="bg-brand-soft rounded-2xl p-4">
        <p className="text-ink-2 text-[13px] font-semibold">
          {editing ? 'Need a new password?' : 'Suggested password'}
        </p>
        <span className="mt-2 mb-3 block font-mono text-[15px] font-semibold break-all">
          {suggestion}
        </span>
        <div className="flex items-center gap-2.5">
          <Button size="sm" onClick={() => onUse(suggestion)}>
            <CornerDownLeft />
            Use it
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSuggestion(generatePassword(loadGeneratorOptions()))}
          >
            <RefreshCw />
            Another
          </Button>
        </div>
      </div>
      {editing ? (
        <Info icon={<History />}>
          Saving a new password updates “Last changed”. The old one isn't kept, so change it on the
          website first.
        </Info>
      ) : (
        <Info icon={<Copy />}>You'll be warned if you reuse a password from another login.</Info>
      )}
      <Info icon={<LockKeyhole />}>
        Only you can read this. It's encrypted here before it's sent; the server and IT only ever
        see scrambled text.
      </Info>
    </aside>
  )
}
