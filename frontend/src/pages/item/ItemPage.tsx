/**
 * /vault/items/:id: one password. Header band, a warning strip only when it's weak or reused,
 * sign-in details with Copy/Show, notes, and strength + history on the side.
 */
import { useMemo } from 'react'
import { Pencil, SearchX, Trash2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { useVaultHealth } from '@/features/vault/use-health'
import { refreshTrashCount } from '@/features/vault/trash-count'
import { useItem } from '@/features/vault/use-item'
import { BackHeader } from '@/layouts/app/BackHeader'
import { useAction } from '@/lib/use-action'
import { paths } from '@/router/paths'
import { trashItem } from '@/vault/vault'
import {
  BigIcon,
  Button,
  buttonClass,
  ErrorState,
  LoadingState,
  Notice,
  toast,
  type Score,
} from '@/ui'
import { CredentialRows } from './CredentialRows'
import { ItemHero } from './ItemHero'
import { ItemSide } from './ItemSide'
import { strengthText } from './strength-text'

export default function ItemPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const lookup = useItem(id)
  const { byId } = useVaultHealth()
  const health = useMemo(() => (id ? byId.get(id) : undefined), [byId, id])

  const trash = useAction(async () => {
    if (!id) return
    await trashItem(id)
    void refreshTrashCount()
    toast.show('Moved to the trash. You can restore it for 30 days.')
    navigate(paths.vault)
  })

  const back = <BackHeader to={paths.vault} label="Vault" />
  if (lookup.state === 'loading')
    return (
      <>
        {back}
        <LoadingState />
      </>
    )
  if (lookup.state === 'error')
    return (
      <>
        {back}
        <ErrorState title="Couldn't open your vault" />
      </>
    )
  if (lookup.state === 'missing' || !lookup.item.data) {
    return (
      <>
        {back}
        <div className="grid justify-items-center px-8 py-12 text-center">
          <BigIcon>
            <SearchX />
          </BigIcon>
          <h1 className="font-display mt-4 mb-1.5 text-[23px] font-extrabold">
            {lookup.state === 'missing'
              ? 'This password isn’t in your vault'
              : 'This password can’t be read'}
          </h1>
          <p className="text-ink-2 mb-5 max-w-[420px]">
            {lookup.state === 'missing'
              ? 'It may have been moved to the trash on another device.'
              : 'It may have been saved with a different key.'}
          </p>
          <Link to={paths.vault} className={buttonClass({ variant: 'secondary' })}>
            Back to the vault
          </Link>
        </div>
      </>
    )
  }

  const { item } = lookup
  const data = item.data!
  const h = health ?? { health: 'none' as const, score: 0 as const, reusedWith: [] }

  return (
    <>
      <BackHeader
        to={paths.vault}
        label="Vault"
        actions={
          <>
            <Link
              to={paths.vaultEdit(item.id)}
              className={buttonClass(
                { variant: 'secondary' },
                'w-10 px-0! md:w-auto md:px-[18px]!',
              )}
              aria-label="Edit"
            >
              <Pencil />
              <span className="hidden md:inline">Edit</span>
            </Link>
            <Button
              variant="danger"
              className="w-10 px-0! md:w-auto md:px-[18px]!"
              aria-label="Move to trash"
              loading={trash.busy}
              onClick={() => trash.run()}
            >
              {!trash.busy && <Trash2 />}
              <span className="hidden md:inline">Move to trash</span>
            </Button>
          </>
        }
      />
      <ItemHero data={data} />
      {trash.error && (
        <Notice tone="bad" className="mx-5 mt-3.5 md:mx-6">
          {trash.error}
        </Notice>
      )}
      {(h.health === 'weak' || h.health === 'reused') && (
        <Notice
          tone={h.health === 'weak' ? 'warn' : 'bad'}
          title={
            h.health === 'weak'
              ? 'This password is easy to guess'
              : 'This password is used somewhere else too'
          }
          className="mx-5 mt-3.5 md:mx-6"
          action={
            <Link
              to={paths.vaultEdit(item.id)}
              className={buttonClass({ variant: 'secondary', size: 'sm' }, 'w-full md:w-auto')}
            >
              Change it
            </Link>
          }
        >
          Change it on the website, then save the new one here.
        </Notice>
      )}
      <div className="grid gap-[26px] px-5 pt-[18px] pb-10 md:grid-cols-[minmax(0,1fr)_300px] md:gap-8 md:px-8 md:pt-[26px] md:pb-9">
        <section className="min-w-0">
          <h2 className="text-muted mb-2.5 text-[12.5px] font-semibold">Sign-in details</h2>
          <CredentialRows data={data} score={(h.score || 1) as Score} strength={strengthText(h)} />
          <h2 className="text-muted mt-6 mb-2.5 text-[12.5px] font-semibold">Notes</h2>
          <div className="text-ink-2 rounded-2xl bg-[#F6F7FB] px-[18px] py-4 text-[14.5px] leading-relaxed whitespace-pre-wrap">
            {data.notes || (
              <span className="text-muted">
                Nothing here yet. Use Edit to add where the MFA codes go, who else uses this login,
                and so on.
              </span>
            )}
          </div>
        </section>
        <ItemSide item={item} health={h} />
      </div>
    </>
  )
}
