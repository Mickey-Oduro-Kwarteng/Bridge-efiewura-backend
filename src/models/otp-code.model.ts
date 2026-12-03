import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Session } from './session.model';
import { OtpPurpose } from './types';

/**
 * A 6-digit code emailed for sign-in step 2 or a step-up check (SR-02, SR-09).
 * Only an HMAC of the code is stored. A code works once, for one session and one purpose,
 * for 10 minutes, and dies after 5 wrong tries.
 */
@Entity('otp_code')
@Index(['sessionId', 'purpose'])
export class OtpCode {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'user_id', type: 'uuid' }) userId!: string;
  @Column({ name: 'session_id', type: 'uuid' }) sessionId!: string;
  @ManyToOne(() => Session, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'session_id' })
  session!: Session;
  @Column({ type: 'varchar' }) purpose!: OtpPurpose;
  @Column({ name: 'code_hash' }) codeHash!: string;
  @Column({ default: 0 }) attempts!: number;
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt!: Date;
  @Column({ name: 'used_at', type: 'timestamptz', nullable: true }) usedAt!: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}
