/**
 * Devices that can confirm it's you. Rename freely; removing one asks for a fresh Face ID check
 * (step-up), and the last device can't be removed (the backend says LAST_DEVICE).
 */
import { useState } from 'react'
import { KeyRound, Plus, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import type { Passkey } from '@/api/types'
import { removeDevice } from '@/flows/devices'
import { SettingsLine, SettingsRow } from '@/layouts/app/SettingsRow'
import { errorMessage } from '@/lib/error-message'
import { relativeTime } from '@/lib/time'
import { PasskeyCancelledError } from '@/passkey/types'
import { paths } from '@/router/paths'
import { Button, buttonClass, ConfirmDialog, toast } from '@/ui'
import { RenameDeviceDialog } from './RenameDeviceDialog'

type Props = { devices: Passkey[]; onChange(devices: Passkey[]): void }

export function DevicesSection({ devices, onChange }: Props) {
  const [renaming, setRenaming] = useState<Passkey | null>(null)
  const [removing, setRemoving] = useState<Passkey | null>(null)
  const [busy, setBusy] = useState(false)

  async function remove(device: Passkey) {
    setBusy(true)
    try {
      await removeDevice(device.id)
      onChange(devices.filter((d) => d.id !== device.id))
      toast.show(`${device.deviceName} was removed`)
    } catch (e) {
      if (!(e instanceof PasskeyCancelledError)) toast.error(errorMessage(e))
    } finally {
      setBusy(false)
      setRemoving(null)
    }
  }

  return (
    <SettingsRow
      title="Devices"
      description="Each one can confirm it's you with Face ID, a fingerprint or Windows Hello."
    >
      <div>
        {devices.map((d) => (
          <SettingsLine
            key={d.id}
            icon={<KeyRound />}
            title={d.deviceName}
            detail={`Added ${relativeTime(d.createdAt)} · ${d.lastUsedAt ? `used ${relativeTime(d.lastUsedAt)}` : 'not used yet'}`}
          >
            <Button variant="ghost" size="sm" onClick={() => setRenaming(d)}>
              Rename
            </Button>
            {devices.length > 1 && (
              <Button
                variant="danger"
                size="sm"
                aria-label={`Remove ${d.deviceName}`}
                onClick={() => setRemoving(d)}
              >
                <Trash2 className="md:hidden" />
                <span className="max-md:hidden">Remove</span>
              </Button>
            )}
          </SettingsLine>
        ))}
      </div>
      <Link
        to={paths.accountAddDevice}
        className={buttonClass({ variant: 'secondary', size: 'sm' }, 'mt-3')}
      >
        <Plus />
        Add a device
      </Link>
      {devices.length === 1 && (
        <p className="text-muted mt-2.5 text-[12.5px]">
          This is your only device, so it can't be removed. Add another first.
        </p>
      )}

      <RenameDeviceDialog
        key={renaming?.id ?? 'none'}
        device={renaming}
        onClose={() => setRenaming(null)}
        onRenamed={(updated) => {
          onChange(devices.map((d) => (d.id === updated.id ? updated : d)))
          setRenaming(null)
          toast.show('Device renamed')
        }}
      />
      <ConfirmDialog
        open={!!removing}
        tone="danger"
        icon={<Trash2 />}
        title={`Remove ${removing?.deviceName ?? 'this device'}?`}
        description="It won't be able to sign in or confirm it's you any more. You'll be asked for Face ID first."
        confirmLabel="Remove device"
        busy={busy}
        onConfirm={() => removing && remove(removing)}
        onCancel={() => setRemoving(null)}
      />
    </SettingsRow>
  )
}
