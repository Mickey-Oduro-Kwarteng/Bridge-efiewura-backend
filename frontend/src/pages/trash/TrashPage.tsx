/**
 * /vault/trash: deleted passwords wait here for 30 days. Restore puts one back; Delete for good
 * asks first. The list is read fresh each visit (it isn't part of the synced vault).
 */
import { useCallback, useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { refreshTrashCount, setTrashCount } from '@/features/vault/trash-count'
import { PageHeader } from '@/layouts'
import { errorMessage } from '@/lib/error-message'
import { deleteForever, listTrash, restoreItem, type TrashedItem } from '@/vault/vault'
import { BigIcon, ConfirmDialog, ErrorState, LoadingState, toast } from '@/ui'
import { TrashRow } from './TrashRow'

type Load = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; items: TrashedItem[] }

export default function TrashPage() {
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<TrashedItem | null>(null)

  const refresh = useCallback(() => {
    listTrash().then(
      (items) => {
        setLoad({ state: 'ready', items })
        setTrashCount(items.length)
      },
      () => setLoad({ state: 'failed' }),
    )
  }, [])
  useEffect(refresh, [refresh])

  const drop = (id: string) =>
    setLoad((l) =>
      l.state === 'ready' ? { state: 'ready', items: l.items.filter((i) => i.id !== id) } : l,
    )

  async function act(item: TrashedItem, kind: 'restore' | 'delete') {
    setBusyId(item.id)
    try {
      if (kind === 'restore') await restoreItem(item.id)
      else await deleteForever(item.id)
      drop(item.id)
      void refreshTrashCount()
      toast.show(
        kind === 'restore'
          ? `${item.data?.site ?? 'Item'} is back in your vault`
          : 'Deleted for good',
      )
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusyId(null)
      setDeleting(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Trash"
        subtitle="Deleted passwords stay here for 30 days, then they're gone for good."
      />
      {load.state === 'loading' && <LoadingState />}
      {load.state === 'failed' && <ErrorState title="Couldn't open the trash" onRetry={refresh} />}
      {load.state === 'ready' && !load.items.length && (
        <div className="grid justify-items-center px-8 py-12 text-center">
          <BigIcon>
            <Trash2 />
          </BigIcon>
          <h2 className="font-display mt-4 mb-1.5 text-[23px] font-extrabold">
            The trash is empty
          </h2>
          <p className="text-ink-2 max-w-[420px]">
            Passwords you delete wait here for 30 days, in case you change your mind.
          </p>
        </div>
      )}
      {load.state === 'ready' && load.items.length > 0 && (
        <ul className="border-line border-b">
          {load.items.map((item) => (
            <TrashRow
              key={item.id}
              item={item}
              busy={busyId === item.id}
              onRestore={() => act(item, 'restore')}
              onDelete={() => setDeleting(item)}
            />
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!deleting}
        tone="danger"
        icon={<Trash2 />}
        title={`Delete ${deleting?.data?.site ?? 'this password'} for good?`}
        description="It will be removed straight away and can't be brought back."
        confirmLabel="Delete for good"
        busy={!!deleting && busyId === deleting.id}
        onConfirm={() => deleting && act(deleting, 'delete')}
        onCancel={() => setDeleting(null)}
      />
    </>
  )
}
