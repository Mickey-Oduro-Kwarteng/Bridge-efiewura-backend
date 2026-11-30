/**
 * MOCK MODE ONLY (VITE_PASSKEY=mock): stands in for the browser's own Face ID / Windows Hello
 * prompt, so every passkey step can be tried, including cancelling and failing.
 * Loaded lazily; a build with real passkeys never includes it.
 */
import { useEffect, useState } from 'react'
import { CircleSlash, Fingerprint, KeyRound } from 'lucide-react'
import type { MockPromptAnswer, MockPromptRequest } from '@/passkey/mock'
import { setMockPasskeyPrompt } from '@/passkey/mock'
import { cn } from '@/lib/cn'
import { Button, Dialog, ScanBadge } from '@/ui'

type Pending = { req: MockPromptRequest; answer: (a: MockPromptAnswer) => void }

export default function FaceIdSheetHost() {
  const [pending, setPending] = useState<Pending | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)

  useEffect(() => {
    setMockPasskeyPrompt(
      (req) =>
        new Promise<MockPromptAnswer>((resolve) => {
          setChosen(req.kind === 'authenticate' ? (req.credentials[0]?.id ?? null) : null)
          setPending({ req, answer: resolve })
        }),
    )
  }, [])

  const reply = (a: MockPromptAnswer) => {
    pending?.answer(a)
    setPending(null)
  }

  const req = pending?.req
  const creds = req?.kind === 'authenticate' ? req.credentials : []
  const title = req?.kind === 'register' ? 'Create a passkey' : 'Use your passkey'
  const description =
    req?.kind === 'register'
      ? `Save a passkey for ${req.userName} on this device (${req.rpId}).`
      : creds.length
        ? `Sign in to ${req?.rpId} with Face ID.`
        : `No passkey for ${req?.rpId} is saved on this device.`

  return (
    <Dialog
      open={!!pending}
      onClose={() => reply('cancel')}
      title={title}
      description={description}
      media={
        <>
          <p className="text-muted mb-3 inline-flex rounded-full border border-dashed border-[#C9D0E6] px-2.5 py-1 text-[11.5px] font-semibold">
            Simulated: stands in for your browser’s Face ID prompt
          </p>
          <ScanBadge />
        </>
      }
      actions={
        <>
          <Button
            size="lg"
            block
            autoFocus
            disabled={req?.kind === 'authenticate' && !creds.length}
            onClick={() => reply(chosen ? { credentialId: chosen } : 'allow')}
          >
            <Fingerprint />
            Allow
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => reply('fail')}>
              <CircleSlash />
              Not recognised
            </Button>
            <Button variant="secondary" onClick={() => reply('cancel')}>
              Cancel
            </Button>
          </div>
        </>
      }
    >
      {creds.length > 1 && (
        <fieldset className="mb-5 grid gap-2 text-left">
          <legend className="text-ink-2 mb-2 text-[13px] font-semibold">Choose a passkey</legend>
          {creds.map((c) => (
            <label
              key={c.id}
              className={cn(
                'rounded-tile flex cursor-pointer items-center gap-3 border px-3.5 py-2.5 text-sm',
                chosen === c.id ? 'border-brand shadow-focus' : 'border-edge',
              )}
            >
              <input
                type="radio"
                name="mock-credential"
                className="accent-brand"
                checked={chosen === c.id}
                onChange={() => setChosen(c.id)}
              />
              <KeyRound aria-hidden="true" className="text-muted size-4" />
              <span className="min-w-0 truncate">{c.userName}</span>
            </label>
          ))}
        </fieldset>
      )}
    </Dialog>
  )
}
