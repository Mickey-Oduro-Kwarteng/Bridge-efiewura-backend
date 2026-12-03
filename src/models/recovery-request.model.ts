import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { RecoveryType, RecoveryStatus } from './types';

@Entity('recovery_request')
export class RecoveryRequest {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'user_id', type: 'uuid' }) userId!: string;
  @Column({ type: 'varchar' }) type!: RecoveryType;
  @Column({ type: 'varchar', default: 'started' }) status!: RecoveryStatus;
  /** hash of the one-time token that lets /recovery/complete set a new password */
  @Column({ name: 'token_hash', type: 'varchar', nullable: true, unique: true }) tokenHash!: string | null;
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true }) expiresAt!: Date | null;
  @Column({ type: 'varchar', nullable: true }) ip!: string | null;
  /** Full recovery (GH-16): the one-off public key made in the staff member's browser. */
  @Column({ name: 'recipient_public_key', type: 'text', nullable: true }) recipientPublicKey!: string | null;
  /** Full recovery: the vault key re-encrypted to that public key once an admin approves. Cleared on completion. */
  @Column({ name: 'rewrapped_key', type: 'text', nullable: true }) rewrappedKey!: string | null;
  @Column({ name: 'decided_by', type: 'uuid', nullable: true }) decidedBy!: string | null;
  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true }) decidedAt!: Date | null;
  @Column({ name: 'decision_reason', type: 'varchar', nullable: true }) decisionReason!: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true }) completedAt!: Date | null;
}
