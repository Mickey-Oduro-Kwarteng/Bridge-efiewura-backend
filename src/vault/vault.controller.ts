import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, MoreThan, Not, Repository } from 'typeorm';
import { Auth, RequireSession } from '../common/auth.guard';
import { VaultItemCreateDto, VaultItemUpdateDto, VaultListQuery } from '../common/dto';
import { AppError } from '../common/errors';
import { ResolvedSession } from '../common/sessions.service';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { User, VaultItem } from '../entities';
import { ApiErrors, PurgedDto, TrashItemDto, TrashedDto, VaultItemDto, VaultListDto } from '../common/api-docs';

/**
 * SR-04/SR-05: the server stores and returns only ciphertext made in the browser.
 * It never sees, decrypts or searches item contents (search runs in the browser, US-14).
 */
@ApiTags('Vault')
@Controller('vault')
@RequireSession('full')
export class VaultController {
  constructor(
    @InjectRepository(VaultItem) private readonly items: Repository<VaultItem>,
    private readonly dataSource: DataSource,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('items')
  @ApiOperation({ summary: 'List my items, or the changes since a revision (including deletions)' })
  @ApiResponse({ status: 200, type: VaultListDto })
  async list(@Query() query: VaultListQuery, @Auth() auth: ResolvedSession) {
    const userId = auth.user.id;
    const where = query.since !== undefined
      ? { userId, revision: MoreThan(query.since) }
      : { userId, deletedAt: IsNull() };
    const [rows, user] = await Promise.all([
      this.items.find({ where, order: { revision: 'ASC' } }),
      this.dataSource.getRepository(User).findOneByOrFail({ id: userId }),
    ]);
    return { revision: user.vaultRevision, items: rows.map(toDto) };
  }

  @Get('items/:id')
  @ApiOperation({ summary: 'One item' })
  @ApiResponse({ status: 200, type: VaultItemDto })
  @ApiErrors('NOT_FOUND')
  async get(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession) {
    return toDto(await this.mine(this.items.manager, id, auth.user.id));
  }

  @Post('items')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add an item (US-10)' })
  @ApiResponse({ status: 201, type: VaultItemDto })
  @ApiErrors('VAULT_FULL')
  async create(@Body() dto: VaultItemCreateDto, @Auth() auth: ResolvedSession) {
    return this.dataSource.transaction(async (tx) => {
      const revision = await this.bump(tx, auth.user.id); // also locks the user row, so the quota check can't race
      await this.assertQuota(tx, auth.user.id, 1, dto.encryptedData.length);
      const item = await tx.save(tx.create(VaultItem, { userId: auth.user.id, encryptedData: dto.encryptedData, revision }));
      return toDto(item);
    });
  }

  @Put('items/:id')
  @ApiOperation({ summary: 'Update an item (US-12); 409 if it changed elsewhere first' })
  @ApiResponse({ status: 200, type: VaultItemDto })
  @ApiErrors('VAULT_CONFLICT', 'NOT_FOUND', 'VAULT_FULL')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: VaultItemUpdateDto, @Auth() auth: ResolvedSession) {
    return this.dataSource.transaction(async (tx) => {
      const item = await this.mine(tx, id, auth.user.id, true);
      if (item.revision !== dto.revision) {
        throw new AppError(HttpStatus.CONFLICT, 'VAULT_CONFLICT', 'This item was changed on another device. Review the latest version before saving.', {
          current: toDto(item),
        });
      }
      item.revision = await this.bump(tx, auth.user.id);
      await this.assertQuota(tx, auth.user.id, 0, dto.encryptedData.length - item.encryptedData.length);
      item.encryptedData = dto.encryptedData;
      return toDto(await tx.save(item));
    });
  }

  @Delete('items/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-13: move an item to the trash. It can be restored for 30 days' })
  @ApiErrors('NOT_FOUND')
  @ApiResponse({ status: 200, type: TrashedDto })
  async remove(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession) {
    return this.dataSource.transaction(async (tx) => {
      const item = await this.mine(tx, id, auth.user.id, true);
      item.deletedAt = new Date();
      item.revision = await this.bump(tx, auth.user.id);
      await tx.save(item);
      return { id: item.id, revision: item.revision, deleted: true, purgeAfter: purgeDate(item.deletedAt) };
    });
  }

  @Get('trash')
  @ApiOperation({ summary: 'US-13: items in the trash, with the date each will be deleted for good' })
  @ApiResponse({ status: 200, type: [TrashItemDto] })
  async trash(@Auth() auth: ResolvedSession) {
    const rows = await this.items.find({
      where: { userId: auth.user.id, deletedAt: Not(IsNull()), purgedAt: IsNull() },
      order: { deletedAt: 'DESC' },
    });
    return rows.map((i) => ({ id: i.id, encryptedData: i.encryptedData, revision: i.revision, deletedAt: i.deletedAt, purgeAfter: purgeDate(i.deletedAt!) }));
  }

  @Post('items/:id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-13: restore an item from the trash' })
  @ApiResponse({ status: 200, type: VaultItemDto })
  @ApiErrors('NOT_FOUND', 'VAULT_FULL')
  async restore(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession) {
    return this.dataSource.transaction(async (tx) => {
      const item = await this.trashed(tx, id, auth.user.id);
      item.revision = await this.bump(tx, auth.user.id);
      await this.assertQuota(tx, auth.user.id, 1, item.encryptedData.length);
      item.deletedAt = null;
      return toDto(await tx.save(item));
    });
  }

  @Delete('trash/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-13: delete an item from the trash for good' })
  @ApiErrors('NOT_FOUND')
  @ApiResponse({ status: 200, type: PurgedDto })
  async purge(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession) {
    return this.dataSource.transaction(async (tx) => {
      const item = await this.trashed(tx, id, auth.user.id);
      item.encryptedData = '';
      item.purgedAt = new Date();
      item.revision = await this.bump(tx, auth.user.id);
      await tx.save(item);
      return { id: item.id, revision: item.revision, purged: true };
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

export const TRASH_DAYS = 30;
const purgeDate = (deletedAt: Date) => new Date(deletedAt.getTime() + TRASH_DAYS * 24 * 3600_000);

function toDto(i: VaultItem) {
  return {
    id: i.id,
    encryptedData: i.deletedAt ? null : i.encryptedData,
    revision: i.revision,
    deleted: !!i.deletedAt,
    createdAt: i.createdAt,
    updatedAt: i.updatedAt,
  };
}
