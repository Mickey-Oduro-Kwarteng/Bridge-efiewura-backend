/** Mirrors the backend's VaultController: ciphertext only, revisions, trash for 30 days. */
import { nowIso, uuid, type MItem } from '../db'
import { MockError, route, VAULT_QUOTA, type Ctx } from '../kit'
import { envelope } from './shared'

const TRASH_DAYS = 30
const purgeDate = (deletedAt: string) =>
  new Date(new Date(deletedAt).getTime() + TRASH_DAYS * 86_400_000).toISOString()

const toDto = (i: MItem) => ({
  id: i.id,
  encryptedData: i.deletedAt ? null : i.encryptedData,
  revision: i.revision,
  deleted: !!i.deletedAt,
  createdAt: i.createdAt,
  updatedAt: i.updatedAt,
})

const bump = (ctx: Ctx) => ++ctx.user.vaultRevision

function assertQuota(ctx: Ctx, addItems: number, addBytes: number) {
  const live = ctx.db.items.filter((i) => i.userId === ctx.user.id && !i.deletedAt)
  const bytes = live.reduce((n, i) => n + i.encryptedData.length, 0)
  if (live.length + addItems > VAULT_QUOTA.maxItems || bytes + addBytes > VAULT_QUOTA.maxBytes) {
    throw new MockError(
      413,
      'VAULT_FULL',
      `Your vault is full (limit ${VAULT_QUOTA.maxItems} items). Delete some items first.`,
      VAULT_QUOTA,
    )
  }
}

const mine = (ctx: Ctx) => {
  const item = ctx.db.items.find(
    (i) => i.id === ctx.params.id && i.userId === ctx.user.id && !i.deletedAt,
  )
  if (!item) throw new MockError(404, 'NOT_FOUND', 'Item not found.')
  return item
}

const trashed = (ctx: Ctx) => {
  const item = ctx.db.items.find(
    (i) => i.id === ctx.params.id && i.userId === ctx.user.id && i.deletedAt && !i.purgedAt,
  )
  if (!item) throw new MockError(404, 'NOT_FOUND', 'Item not found in the trash.')
  return item
}

/** Purges items 30 days in the trash, like the backend's cleanup job. */
function purgeOld(ctx: Ctx) {
  for (const i of ctx.db.items) {
    if (i.deletedAt && !i.purgedAt && new Date(purgeDate(i.deletedAt)).getTime() < Date.now()) {
      i.encryptedData = ''
      i.purgedAt = nowIso()
    }
  }
}

const S = { session: ['full' as const] }

export const vaultHandlers = [
  route(
    'get',
    '/vault/items',
    (ctx) => {
      purgeOld(ctx)
      const sinceRaw = ctx.query.get('since')
      const since = sinceRaw === null ? undefined : Number(sinceRaw)
      if (since !== undefined && (!Number.isInteger(since) || since < 0))
        throw new MockError(400, 'VALIDATION', 'since must be a whole number.')
      const rows = ctx.db.items
        .filter(
          (i) =>
            i.userId === ctx.user.id && (since !== undefined ? i.revision > since : !i.deletedAt),
        )
        .sort((a, b) => a.revision - b.revision)
      return { revision: ctx.user.vaultRevision, items: rows.map(toDto) }
    },
    S,
  ),

  route('get', '/vault/items/:id', (ctx) => toDto(mine(ctx)), S),

  route(
    'post',
    '/vault/items',
    (ctx) => {
      const encryptedData = envelope(ctx.body, 'encryptedData', { max: 100_000 })
      const revision = bump(ctx)
      assertQuota(ctx, 1, encryptedData.length)
      const item: MItem = {
        id: uuid(),
        userId: ctx.user.id,
        encryptedData,
        revision,
        deletedAt: null,
        purgedAt: null,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      }
      ctx.db.items.push(item)
      return toDto(item)
    },
    { ...S, status: 201 },
  ),

  route(
    'put',
    '/vault/items/:id',
    (ctx) => {
      const encryptedData = envelope(ctx.body, 'encryptedData', { max: 100_000 })
      const revision = ctx.body.revision
      if (!Number.isInteger(revision))
        throw new MockError(400, 'VALIDATION', 'revision must be a whole number.')
      const item = mine(ctx)
      if (item.revision !== revision) {
        throw new MockError(
          409,
          'VAULT_CONFLICT',
          'This item was changed on another device. Review the latest version before saving.',
          { current: toDto(item) },
        )
      }
      item.revision = bump(ctx)
      assertQuota(ctx, 0, encryptedData.length - item.encryptedData.length)
      item.encryptedData = encryptedData
      item.updatedAt = nowIso()
      return toDto(item)
    },
    S,
  ),

  route(
    'delete',
    '/vault/items/:id',
    (ctx) => {
      const item = mine(ctx)
      item.deletedAt = nowIso()
      item.revision = bump(ctx)
      item.updatedAt = nowIso()
      return {
        id: item.id,
        revision: item.revision,
        deleted: true,
        purgeAfter: purgeDate(item.deletedAt),
      }
    },
    S,
  ),

  route(
    'get',
    '/vault/trash',
    (ctx) => {
      purgeOld(ctx)
      return ctx.db.items
        .filter((i) => i.userId === ctx.user.id && i.deletedAt && !i.purgedAt)
        .sort((a, b) => b.deletedAt!.localeCompare(a.deletedAt!))
        .map((i) => ({
          id: i.id,
          encryptedData: i.encryptedData,
          revision: i.revision,
          deletedAt: i.deletedAt!,
          purgeAfter: purgeDate(i.deletedAt!),
        }))
    },
    S,
  ),

  route(
    'post',
    '/vault/items/:id/restore',
    (ctx) => {
      const item = trashed(ctx)
      item.revision = bump(ctx)
      assertQuota(ctx, 1, item.encryptedData.length)
      item.deletedAt = null
      item.updatedAt = nowIso()
      return toDto(item)
    },
    S,
  ),

  route(
    'delete',
    '/vault/trash/:id',
    (ctx) => {
      const item = trashed(ctx)
      item.encryptedData = ''
      item.purgedAt = nowIso()
      item.revision = bump(ctx)
      return { id: item.id, revision: item.revision, purged: true }
    },
    S,
  ),
]
