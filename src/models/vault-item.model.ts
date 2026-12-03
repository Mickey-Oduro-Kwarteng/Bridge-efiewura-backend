import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { User } from './user.model';

@Entity('vault_item')
@Index(['userId', 'revision'])
export class VaultItem {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'user_id', type: 'uuid' }) userId!: string;
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;
  @Column({ name: 'encrypted_data', type: 'text' }) encryptedData!: string;
  @Column() revision!: number;
  /** In the trash since (US-13). Content is kept for 30 days so it can be restored. */
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
  /** Content wiped (deleted permanently, or 30 days in the trash). The row stays as a tombstone for sync. */
  @Column({ name: 'purged_at', type: 'timestamptz', nullable: true }) purgedAt!: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
}

/** US-13: items stay in the trash this long, then their content is wiped. */
export const TRASH_DAYS = 30;

/** When a trashed item will be wiped for good. */
export function purgeAfter(deletedAt: Date): Date {
  return new Date(deletedAt.getTime() + TRASH_DAYS * 24 * 3600_000);
}
