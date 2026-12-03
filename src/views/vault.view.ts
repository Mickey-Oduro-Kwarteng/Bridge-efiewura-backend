// View (the V in MVC): Vault items. Only ciphertext made in the browser ever leaves the server.
// Schema classes document the response in Swagger; the builders below make it from models.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { purgeAfter, VaultItem } from '../models';

export class VaultItemDto {
  @ApiProperty() id!: string;
  @ApiPropertyOptional({ nullable: true, description: 'Ciphertext envelope; null for deleted items in a sync list' }) encryptedData!: string | null;
  @ApiProperty({ description: 'Send back on PUT to detect conflicts' }) revision!: number;
  @ApiProperty() deleted!: boolean;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

export class VaultListDto {
  @ApiProperty({ description: 'Current vault revision; pass as ?since= next time to get only changes' }) revision!: number;
  @ApiProperty({ type: [VaultItemDto] }) items!: VaultItemDto[];
}

export class TrashItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() encryptedData!: string;
  @ApiProperty() revision!: number;
  @ApiProperty() deletedAt!: Date;
  @ApiProperty({ description: 'Wiped for good after this date' }) purgeAfter!: Date;
}

export class TrashedDto {
  @ApiProperty() id!: string;
  @ApiProperty() revision!: number;
  @ApiProperty({ example: true }) deleted!: boolean;
  @ApiProperty() purgeAfter!: Date;
}

export class PurgedDto {
  @ApiProperty() id!: string;
  @ApiProperty() revision!: number;
  @ApiProperty({ example: true }) purged!: boolean;
}

// ---------- builders ----------

export const vaultItemView = (i: VaultItem) => ({
  id: i.id,
  encryptedData: i.deletedAt ? null : i.encryptedData,
  revision: i.revision,
  deleted: !!i.deletedAt,
  createdAt: i.createdAt,
  updatedAt: i.updatedAt,
});

export const vaultListView = (revision: number, items: VaultItem[]) => ({ revision, items: items.map(vaultItemView) });

export const trashItemView = (i: VaultItem) => ({
  id: i.id,
  encryptedData: i.encryptedData,
  revision: i.revision,
  deletedAt: i.deletedAt,
  purgeAfter: purgeAfter(i.deletedAt!),
});

export const trashedView = (i: VaultItem) => ({ id: i.id, revision: i.revision, deleted: true, purgeAfter: purgeAfter(i.deletedAt!) });

export const purgedView = (i: VaultItem) => ({ id: i.id, revision: i.revision, purged: true });
