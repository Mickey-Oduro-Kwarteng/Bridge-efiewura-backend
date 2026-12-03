/**
 * /account/devices/add: a phone (QR code), a security key, or this computer. Needs a fresh Face
 * ID check first; the browser then shows its own prompt for the chosen kind.
 */
import { useState, type FormEvent } from 'react'
import { ArrowRight, Type } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { addDevice, suggestDeviceName, type DeviceKind } from '@/flows/devices'
import { PageHeader } from '@/layouts'
import { BackHeader } from '@/layouts/app/BackHeader'
import { useAction } from '@/lib/use-action'
import { PasskeyCancelledError } from '@/passkey/types'
import { paths } from '@/router/paths'
import { useSession } from '@/session/hooks'
import { Button, buttonClass, Notice, TextField, toast } from '@/ui'
import { DeviceKindPicker } from './DeviceKindPicker'
import { SideInfo } from './SideInfo'

const STEPS: Record<DeviceKind, string[]> = {
  phone: [
    'Confirm it’s you with Face ID on this computer.',
    'A QR code appears. Scan it with the phone’s camera.',
    'Confirm on the phone. It’s added, and you get an email about it.',
  ],
  'security-key': [
    'Confirm it’s you with Face ID on this computer.',
    'Plug in or tap the security key when asked.',
    'Touch the key. It’s added, and you get an email about it.',
  ],
  'this-device': [
    'Confirm it’s you with Face ID.',
    'Windows Hello, Touch ID or your PIN asks to save a passkey.',
    'Allow it. It’s added, and you get an email about it.',
  ],
}

export default function AddDevicePage() {
  const { user } = useSession()
  const navigate = useNavigate()
  const first = user?.name.split(/\s+/)[0] ?? 'My'
  const defaultName = (k: DeviceKind) =>
    k === 'phone' ? `${first}'s phone` : k === 'security-key' ? 'Security key' : suggestDeviceName()
  const [kind, setKind] = useState<DeviceKind>('phone')
  const [name, setName] = useState(defaultName('phone'))
  const [edited, setEdited] = useState(false)

  const add = useAction(async () => {
    try {
      const device = await addDevice(name, kind)
      toast.show(
        device.hasRecoveryBackup
          ? `${device.passkey.deviceName} was added`
          : `${device.passkey.deviceName} was added. It can sign in, but can't reset a forgotten password.`,
        { durationMs: 6_000 },
      )
      navigate(paths.account)
    } catch (e) {
      if (!(e instanceof PasskeyCancelledError)) throw e
    }
  })
  const invalid = !name.trim() || name.trim().length > 60

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!invalid) void add.run()
  }

  return (
    <>
      <BackHeader to={paths.account} label="Account & security" />
      <PageHeader
        title="Add a device"
        subtitle="Each device can confirm it's you with Face ID, a fingerprint or a PIN."
        toggle={false}
        className="md:pt-1!"
      />
      <div className="md:border-line grid md:grid-cols-[1fr_340px] md:border-t">
        <form
          onSubmit={submit}
          className="grid max-w-[620px] content-start gap-[18px] px-5 pb-6 md:px-8 md:pt-[26px] md:pb-10"
        >
          <DeviceKindPicker
            value={kind}
            onChange={(k) => {
              setKind(k)
              if (!edited) setName(defaultName(k))
            }}
          />
          <TextField
            label="Name it"
            icon={<Type />}
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setEdited(true)
            }}
            error={invalid ? 'Give it a name, up to 60 characters.' : undefined}
            maxLength={80}
          />
          {add.error && <Notice tone="bad">{add.error}</Notice>}
          <div className="flex gap-2.5">
            <Button type="submit" loading={add.busy} disabled={invalid}>
              Continue
              {!add.busy && <ArrowRight />}
            </Button>
            <Link to={paths.account} className={buttonClass({ variant: 'ghost' })}>
              Cancel
            </Link>
          </div>
        </form>
        <SideInfo title="How it works">
          <ol className="grid gap-3.5">
            {STEPS[kind].map((s, i) => (
              <li key={s} className="text-ink-2 flex gap-3 text-[13.5px] leading-normal">
                <span className="bg-brand-soft text-brand grid size-6 flex-none place-items-center rounded-full text-xs font-bold">
                  {i + 1}
                </span>
                {s}
              </li>
            ))}
          </ol>
        </SideInfo>
      </div>
    </>
  )
}
