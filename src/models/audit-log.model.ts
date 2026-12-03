import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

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

/** The audit events a staff member sees in "My activity" (US-16). Labels live in views/account.view.ts. */
export const ACTIVITY_EVENTS = [
  'signin.completed',
  'signin.password_failed',
  'signin.otp_failed',
  'account.locked',
  'password.changed',
  'signout.everywhere',
  'session.ended',
  'recovery.completed',
  'recovery.full_requested',
  'recovery.full_approved',
  'recovery.full_rejected',
  'security.not_me',
  'admin.user_disabled',
  'admin.user_enabled',
  'admin.user_unlocked',
  'admin.sessions_revoked',
  'admin.role_changed',
] as const;
export type ActivityEvent = (typeof ACTIVITY_EVENTS)[number];
