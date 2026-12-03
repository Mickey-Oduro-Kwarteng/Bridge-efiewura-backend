import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { MailKind } from './types';

/** Every outgoing mail, by hashed recipient: drives the sign-up email cooldown (S5). */
@Entity('mail_send')
@Index(['recipientHash', 'kind', 'createdAt'])
export class MailSend {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'recipient_hash' }) recipientHash!: string;
  @Column({ type: 'varchar' }) kind!: MailKind;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}
