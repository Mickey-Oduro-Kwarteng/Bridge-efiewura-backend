import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from './user.model';
import { SessionStage } from './types';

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
  /** SR-09: when an emailed code was last checked in this session. Sensitive actions need it within 5 minutes. */
  @Column({ name: 'step_up_at', type: 'timestamptz', nullable: true }) stepUpAt!: Date | null;
  @Index() @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt!: Date;
}
