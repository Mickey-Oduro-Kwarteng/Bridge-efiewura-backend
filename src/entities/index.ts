// Bridge Gatehouse data model.
// Nothing here can open a vault or replay a login in readable form:
// - auth_hash is an Argon2id hash of a proof the browser derived from the master password
// - wrapped_* keys are the vault key encrypted in the browser
// - vault_item.encrypted_data is AES-256-GCM ciphertext made in the browser
// - every token (session, email, recovery) is stored as a SHA-256 hash
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type Role = 'staff' | 'admin';
export type SessionStage = 'partial' | 'full' | 'enrol';
export type EmailTokenPurpose = 'signup' | 'device_recovery' | 'full_recovery' | 'not_me';
export type ChallengePurpose = 'register' | 'signin' | 'recovery' | 'step_up';
export type RecoveryType = 'passkey' | 'device' | 'full';
export type RecoveryStatus = 'started' | 'pending_approval' | 'approved' | 'rejected' | 'completed' | 'expired';
export type MailKind = 'signup' | 'recovery_link' | 'security_alert' | 'it_alert' | 'admin_notice';

export interface KdfParams {
  algorithm: 'argon2id';
  memoryKiB: number;
  iterations: number;
  parallelism: number;
}

@Entity('user')
export class User {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true }) email!: string;
  @Column() name!: string;
  @Column({ type: 'varchar', default: 'staff' }) role!: Role;
  @Column({ name: 'auth_hash' }) authHash!: string;
  @Column({ name: 'kdf_params', type: 'jsonb' }) kdfParams!: KdfParams;
  /** base64; random per user, used by the browser for Argon2id */
  @Column() salt!: string;
  @Column({ name: 'wrapped_key_pw' }) wrappedKeyPw!: string;
  @Column({ name: 'wrapped_key_company', type: 'text', nullable: true }) wrappedKeyCompany!: string | null;
  @Column({ default: true }) active!: boolean;
  /** false until the first passkey is registered (US-04) */
  @Column({ default: false }) enrolled!: boolean;
  @Column({ name: 'failed_attempts', default: 0 }) failedAttempts!: number;
  @Column({ name: 'locked_until', type: 'timestamptz', nullable: true }) lockedUntil!: Date | null;
  /** S4: Face ID recovery has its own counter, so wrong passwords never block it. */
  @Column({ name: 'recovery_failed_attempts', default: 0 }) recoveryFailedAttempts!: number;
  @Column({ name: 'recovery_locked_until', type: 'timestamptz', nullable: true }) recoveryLockedUntil!: Date | null;
  /** grows on every vault change; items carry the revision they were last changed at */
  @Column({ name: 'vault_revision', default: 0 }) vaultRevision!: number;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true }) lastLoginAt!: Date | null;

  @OneToMany(() => Passkey, (p) => p.user) passkeys!: Passkey[];
}

@Entity('passkey')
export class Passkey {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index() @Column({ name: 'user_id', type: 'uuid' }) userId!: string;
  @ManyToOne(() => User, (u) => u.passkeys, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;
  /** base64url */
  @Column({ name: 'credential_id', unique: true }) credentialId!: string;
  @Column({ name: 'public_key', type: 'bytea' }) publicKey!: Buffer;
  @Column({ name: 'sign_count', type: 'bigint', default: 0 }) signCount!: string;
  @Column({ type: 'text', array: true, default: '{}' }) transports!: string[];
  @Column({ name: 'device_name' }) deviceName!: string;
  @Column({ name: 'wrapped_key_passkey' }) wrappedKeyPasskey!: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @Column({ name: 'last_used_at', type: 'timestamptz', nullable: true }) lastUsedAt!: Date | null;
}

@Entity('session')
export class Session {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'token_hash', unique: true }) tokenHash!: string;
  @Index() @Column({ name: 'user_id', type: 'uuid' }) userId!: string;
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;
  @Column({ type: 'varchar' }) stage!: SessionStage;
  @Column({ name: 'csrf_token' }) csrfToken!: string;
  @Column({ type: 'varchar', nullable: true }) ip!: string | null;
  @Column({ name: 'user_agent', type: 'varchar', nullable: true }) userAgent!: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @Column({ name: 'last_seen_at', type: 'timestamptz' }) lastSeenAt!: Date;
  /** SR-09: when Face ID was last checked in this session. Sensitive actions need it within 5 minutes. */
  @Column({ name: 'step_up_at', type: 'timestamptz', nullable: true }) stepUpAt!: Date | null;
  @Index() @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt!: Date;
}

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

@Entity('email_token')
export class EmailToken {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'token_hash', unique: true }) tokenHash!: string;
  @Column({ name: 'user_id', type: 'uuid', nullable: true }) userId!: string | null;
  @Column({ type: 'varchar', nullable: true }) email!: string | null;
  @Column({ type: 'varchar', nullable: true }) name!: string | null;
  @Column({ type: 'varchar' }) purpose!: EmailTokenPurpose;
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt!: Date;
  @Column({ default: false }) used!: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}

/** Short-lived WebAuthn challenges, so each step only accepts the challenge it issued. */
@Entity('challenge')
export class Challenge {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true }) challenge!: string;
  @Column({ name: 'user_id', type: 'uuid', nullable: true }) userId!: string | null;
  @Column({ name: 'session_id', type: 'uuid', nullable: true }) sessionId!: string | null;
  @Column({ type: 'varchar' }) purpose!: ChallengePurpose;
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt!: Date;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}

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

@Entity('audit_log')
@Index(['userId', 'createdAt'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'user_id', type: 'uuid', nullable: true }) userId!: string | null;
  @Column({ name: 'actor_id', type: 'uuid', nullable: true }) actorId!: string | null;
  @Column() event!: string;
  @Column({ type: 'jsonb', nullable: true }) detail!: Record<string, unknown> | null;
  @Column({ type: 'varchar', nullable: true }) ip!: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}

/** Every outgoing mail, by hashed recipient: drives the sign-up email cooldown (S5). */
@Entity('mail_send')
@Index(['recipientHash', 'kind', 'createdAt'])
export class MailSend {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'recipient_hash' }) recipientHash!: string;
  @Column({ type: 'varchar' }) kind!: MailKind;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}

@Entity('setting')
export class Setting {
  @PrimaryColumn() key!: string;
  @Column({ type: 'jsonb' }) value!: unknown;
  @Column({ name: 'updated_by', type: 'uuid', nullable: true }) updatedBy!: string | null;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
}

export const ENTITIES = [User, Passkey, Session, VaultItem, EmailToken, Challenge, RecoveryRequest, AuditLog, MailSend, Setting];
