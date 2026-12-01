/**
 * Add password / Edit password: one form. Saving an edit that lost a race with another device
 * shows the conflict strip: keep mine (save over theirs) or use theirs (load it to check).
 */
import { useState, type FormEvent } from 'react'
import { Check } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import type { VaultItemData } from '@/crypto/vault-item'
import { PageHeader } from '@/layouts'
import { useAction } from '@/lib/use-action'
import { paths } from '@/router/paths'
import { useVault } from '@/session/hooks'
import { reusedBy } from '@/vault/health'
import { addItem, updateItem, VaultConflictError, type DecryptedItem } from '@/vault/vault'
import { Button, buttonClass, Notice, toast } from '@/ui'
import { ConflictStrip } from './ConflictStrip'
import { ItemFields } from './ItemFields'
import { SuggestPanel } from './SuggestPanel'

type Props = { initial: VaultItemData; existing?: DecryptedItem }

export function ItemForm({ initial, existing }: Props) {
  const navigate = useNavigate()
  const { items } = useVault()
  const [data, setData] = useState(initial)
  const [base, setBase] = useState({ revision: existing?.revision, data: initial })
  const [conflict, setConflict] = useState<VaultConflictError | null>(null)
  const [tried, setTried] = useState(false)
  const editing = !!existing

  const nameError = tried && !data.site.trim() ? 'Give it a name, like the site or app.' : undefined
  const clean = (d: VaultItemData): VaultItemData => ({
    ...d,
    site: d.site.trim(),
    url: d.url.trim(),
  })

  const save = useAction(async (revision?: number) => {
    try {
      const saved = existing
        ? await updateItem(existing.id, clean(data), revision ?? base.revision)
        : await addItem(clean(data))
      toast.show(editing ? 'Changes saved' : 'Password saved')
      navigate(paths.vaultItem(saved.id), { replace: true })
    } catch (e) {
      if (e instanceof VaultConflictError) return setConflict(e)
      throw e
    }
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    setTried(true)
    if (data.site.trim() && !save.busy) void save.run()
  }

  function useTheirs() {
    const latest = conflict?.latest
    if (!latest?.data) return
    setData(latest.data)
    setBase({ revision: latest.revision, data: latest.data })
    setConflict(null)
    toast.show('Loaded the newer version. Check it, then save.')
  }

  // The name being edited, not whatever a newer version from another device calls it.
  const title = editing ? `Edit ${base.data.site || 'password'}` : 'Add password'
  const cancelTo = existing ? paths.vaultItem(existing.id) : paths.vault

  return (
    <form id="item-form" onSubmit={submit} noValidate>
      <PageHeader
        title={title}
        subtitle="Encrypted on this device before it’s saved."
        actions={
          <>
            <Link to={cancelTo} className={buttonClass({ variant: 'ghost' }, 'max-md:hidden')}>
              Cancel
            </Link>
            <Button type="submit" loading={save.busy && !conflict} className="w-full md:w-auto">
              {!save.busy && <Check />}
              <span className="md:hidden">Save</span>
              <span className="hidden md:inline">{editing ? 'Save changes' : 'Save password'}</span>
            </Button>
          </>
        }
      />
      {conflict && (
        <ConflictStrip
          conflict={conflict}
          base={base.data}
          mine={data}
          busy={save.busy}
          onKeepMine={() => save.run(conflict.latest.revision)}
          onUseTheirs={useTheirs}
        />
      )}
      {save.error && (
        <Notice tone="bad" className="mx-5 mb-4 md:mx-8">
          {save.error}
        </Notice>
      )}
      <div className="md:border-line grid md:min-h-[calc(100%-96px)] md:grid-cols-[1fr_340px] md:border-t">
        <ItemFields
          data={data}
          onChange={(patch) => setData((d) => ({ ...d, ...patch }))}
          nameError={nameError}
          reusedWith={reusedBy(items, data.password, existing?.id)}
        />
        <SuggestPanel
          editing={editing}
          onUse={(password) => setData((d) => ({ ...d, password }))}
        />
      </div>
    </form>
  )
}
