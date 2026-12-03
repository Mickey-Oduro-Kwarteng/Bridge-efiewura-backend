import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { ChallengePurpose } from './types';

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
