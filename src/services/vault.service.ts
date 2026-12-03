import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, MoreThan, Not, Repository } from 'typeorm';
import { AppError } from '../common/errors';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { User, VaultItem } from '../models';
import { vaultItemView } from '../views/vault.view';

/**
 * Vault items (US-10 to US-14). SR-04/SR-05: stores and returns only ciphertext made in the browser.
 * It never sees, decrypts or searches item contents (search runs in the browser, US-14).
 * Every change moves the user's vault revision on, so other devices can sync just the changes.
 */
@Injectable()
export class VaultService {
  constructor(
    @InjectRepository(VaultItem) private readonly items: Repository<VaultItem>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Live items, or everything changed after `since` (including deletions). */
  async list(userId: string, since?: number): Promise<{ revision: number; items: VaultItem[] }> {
    const where = since !== undefined ? { userId, revision: MoreThan(since) } : { userId, deletedAt: IsNull() };
    const [items, user] = await Promise.all([
      this.items.find({ where, order: { revision: 'ASC' } }),
      this.users.findOneByOrFail({ id: userId }),
    ]);
    return { revision: user.vaultRevision, items };
  }

  get(userId: string, id: string): Promise<VaultItem> {
    return this.mine(this.items.manager, id, userId);
  }

  create(userId: string, encryptedData: string): Promise<VaultItem> {
    return this.dataSource.transaction(async (tx) => {
      const revision = await this.bump(tx, userId); // also locks the user row, so the quota check can't race
      await this.assertQuota(tx, userId, 1, encryptedData.length);
      return tx.save(tx.create(VaultItem, { userId, encryptedData, revision }));
    });
  }

  /** 409 VAULT_CONFLICT when the item changed on another device since `revision`. */
  update(userId: string, id: string, encryptedData: string, revision: number): Promise<VaultItem> {
    return this.dataSource.transaction(async (tx) => {
      const item = await this.mine(tx, id, userId, true);
      if (item.revision !== revision) {
        throw new AppError(HttpStatus.CONFLICT, 'VAULT_CONFLICT', 'This item was changed on another device. Review the latest version before saving.', {
          current: vaultItemView(item),
        });
      }
      item.revision = await this.bump(tx, userId);
      await this.assertQuota(tx, userId, 0, encryptedData.length - item.encryptedData.length);
      item.encryptedData = encryptedData;
      return tx.save(item);
    });
  }

  /** US-13: to the trash; restorable for 30 days. */
  trash(userId: string, id: string): Promise<VaultItem> {
    return this.dataSource.transaction(async (tx) => {
      const item = await this.mine(tx, id, userId, true);
      item.deletedAt = new Date();
      item.revision = await this.bump(tx, userId);
      return tx.save(item);
    });
  }

  listTrash(userId: string): Promise<VaultItem[]> {
    return this.items.find({
      where: { userId, deletedAt: Not(IsNull()), purgedAt: IsNull() },
      order: { deletedAt: 'DESC' },
    });
  }

  restore(userId: string, id: string): Promise<VaultItem> {
    return this.dataSource.transaction(async (tx) => {
      const item = await this.trashed(tx, id, userId);
      item.revision = await this.bump(tx, userId);
      await this.assertQuota(tx, userId, 1, item.encryptedData.length);
      item.deletedAt = null;
      return tx.save(item);
    });
  }

  /** Wipes the content now. The row stays as a tombstone so other devices sync the deletion. */
  purge(userId: string, id: string): Promise<VaultItem> {
    return this.dataSource.transaction(async (tx) => {
      const item = await this.trashed(tx, id, userId);
      item.encryptedData = '';
      item.purgedAt = new Date();
      item.revision = await this.bump(tx, userId);
      return tx.save(item);
    });
  }

  private async mine(em: EntityManager, id: string, userId: string, lock = false): Promise<VaultItem> {
    const item = await em.findOne(VaultItem, {
      where: { id, userId, deletedAt: IsNull() },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    // Someone else's item answers exactly like a missing one.
    if (!item) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Item not found.');
    return item;
  }

  private async trashed(em: EntityManager, id: string, userId: string): Promise<VaultItem> {
    const item = await em.findOne(VaultItem, {
      where: { id, userId, deletedAt: Not(IsNull()), purgedAt: IsNull() },
      lock: { mode: 'pessimistic_write' },
    });
    if (!item) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Item not found in the trash.');
    return item;
  }

  /** S7: per-user quota on live items and their total size. Call after bump(), which holds the user row lock. */
  private async assertQuota(tx: EntityManager, userId: string, addItems: number, addBytes: number) {
    const [row] = await tx.query(
      `SELECT count(*)::int AS items, coalesce(sum(length(encrypted_data)), 0)::bigint AS bytes
         FROM vault_item WHERE user_id = $1 AND deleted_at IS NULL`,
      [userId],
    );
    const { maxItems, maxBytes } = this.config.vaultQuota;
    if (row.items + addItems > maxItems || Number(row.bytes) + addBytes > maxBytes) {
      throw new AppError(HttpStatus.PAYLOAD_TOO_LARGE, 'VAULT_FULL', `Your vault is full (limit ${maxItems} items). Delete some items first.`, {
        maxItems,
        maxBytes,
      });
    }
  }

  /** Atomically moves the user's vault revision on by one and returns it. */
  private async bump(tx: EntityManager, userId: string): Promise<number> {
    const raw = await tx.query(`UPDATE "user" SET vault_revision = vault_revision + 1 WHERE id = $1 RETURNING vault_revision`, [userId]);
    return (raw[0]?.[0] ?? raw[0]).vault_revision;
  }
}
