/** A strong password ready to copy, without leaving the vault. Desktop only. */
import { useState } from 'react'
import { Copy, RefreshCw, WandSparkles } from 'lucide-react'
import { copyToClipboard } from '@/features/clipboard/copy'
import { generatePassword } from '@/lib/generator'
import { Button, IconButton } from '@/ui'

export function QuickTile() {
  const [password, setPassword] = useState(() => generatePassword())
  return (
    <section className="relative hidden px-6 py-[22px] before:absolute before:top-[16%] before:bottom-[16%] before:left-0 before:w-px before:bg-[linear-gradient(180deg,transparent,rgba(2,8,135,0.3),transparent)] md:block">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">Quick password</h3>
        <WandSparkles aria-hidden="true" className="text-muted size-[18px]" />
      </div>
      <p className="text-muted mt-1 text-[13px]">Strong, random, ready to paste.</p>
      <p
        className="mt-3.5 mb-3 font-mono text-sm font-semibold break-all"
        aria-label="Suggested password"
      >
        {password}
      </p>
      <div className="flex items-center gap-2.5">
        <Button variant="secondary" size="sm" onClick={() => copyToClipboard(password, 'Password')}>
          <Copy />
          Copy
        </Button>
        <IconButton label="Another password" onClick={() => setPassword(generatePassword())}>
          <RefreshCw />
        </IconButton>
      </div>
    </section>
  )
}
