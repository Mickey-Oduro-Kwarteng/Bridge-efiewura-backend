/**
 * /vault/add and /vault/items/:id/edit. Edit waits for the vault, then opens the form filled in.
 * "Save as a password" on the generator arrives here with the password in the route state.
 */
import { useLocation, useParams } from 'react-router'
import { emptyItem } from '@/crypto/vault-item'
import { useItem } from '@/features/vault/use-item'
import { BackHeader } from '@/layouts/app/BackHeader'
import { paths } from '@/router/paths'
import { ErrorState, LoadingState } from '@/ui'
import { ItemForm } from './ItemForm'

export function AddItemPage() {
  const password = (useLocation().state as { password?: string } | null)?.password ?? ''
  return <ItemForm initial={{ ...emptyItem(), password }} />
}

export function EditItemPage() {
  const { id } = useParams()
  const lookup = useItem(id)
  if (lookup.state === 'loading') return <LoadingState />
  if (lookup.state !== 'ready' || !lookup.item.data) {
    return (
      <>
        <BackHeader to={paths.vault} label="Vault" />
        <ErrorState title="This password can’t be edited">
          It isn’t in your vault any more, or it can’t be read on this device.
        </ErrorState>
      </>
    )
  }
  // key: start a fresh form if another item is opened in the same place.
  return <ItemForm key={lookup.item.id} initial={lookup.item.data} existing={lookup.item} />
}
