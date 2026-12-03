import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from './user.model';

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
