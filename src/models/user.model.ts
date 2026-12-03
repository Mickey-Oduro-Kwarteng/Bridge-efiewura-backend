import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { Role, KdfParams } from './types';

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
  /** true once sign-up is complete (the confirm link was used and a password set) */
  @Column({ default: false }) enrolled!: boolean;
  @Column({ name: 'failed_attempts', default: 0 }) failedAttempts!: number;
  @Column({ name: 'locked_until', type: 'timestamptz', nullable: true }) lockedUntil!: Date | null;
  /** Separate recovery counter. Unused since codes replaced Face ID recovery; kept so old data stays valid. */
  @Column({ name: 'recovery_failed_attempts', default: 0 }) recoveryFailedAttempts!: number;
  @Column({ name: 'recovery_locked_until', type: 'timestamptz', nullable: true }) recoveryLockedUntil!: Date | null;
  /** grows on every vault change; items carry the revision they were last changed at */
  @Column({ name: 'vault_revision', default: 0 }) vaultRevision!: number;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true }) lastLoginAt!: Date | null;
}
