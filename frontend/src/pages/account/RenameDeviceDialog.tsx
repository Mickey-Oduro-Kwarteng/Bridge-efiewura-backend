import { useState, type FormEvent } from 'react'
import { Pencil, Type } from 'lucide-react'
import type { Passkey } from '@/api/types'
import { renameDevice } from '@/flows/devices'
import { useAction } from '@/lib/use-action'
import { BigIcon, Button, Dialog, Notice, TextField } from '@/ui'

type Props = { device: Passkey | null; onClose(): void; onRenamed(device: Passkey): void }

/** Rename a device ("Ama's laptop"). Mounted with a key per device, so it starts filled in. */
export function RenameDeviceDialog({ device, onClose, onRenamed }: Props) {
  const [name, setName] = useState(device?.deviceName ?? '')
  const save = useAction(async () => {
    if (!device) return
    onRenamed(await renameDevice(device.id, name))
  })
  const invalid = !name.trim() || name.trim().length > 60

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!invalid) void save.run()
  }

  return (
    <Dialog
      open={!!device}
      onClose={save.busy ? undefined : onClose}
      title="Rename this device"
      media={
        <BigIcon className="size-16! rounded-[20px]! [&_svg]:size-7!">
          <Pencil />
        </BigIcon>
      }
    >
      <form onSubmit={submit} className="grid gap-3 text-left">
        <TextField
          label="Name"
          icon={<Type />}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          autoFocus
        />
        {save.error && <Notice tone="bad">{save.error}</Notice>}
        <div className="mt-2 grid gap-2">
          <Button type="submit" size="lg" block loading={save.busy} disabled={invalid}>
            Save name
          </Button>
          <Button variant="ghost" block onClick={onClose} disabled={save.busy}>
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
