import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from '../entities';

/** Audit events. Detail must never hold passwords, proofs, keys, tokens or vault data. */
export type AuditEvent =
  | 'signup.started'
  | 'signup.completed'
  | 'passkey.registered'
  | 'signin.password_ok'
  | 'signin.password_failed'
  | 'signin.passkey_failed'
  | 'signin.completed'
  | 'signin.new_device'
  | 'account.locked'
  | 'signout'
  | 'signout.everywhere'
  | 'recovery.passkey_verified'
  | 'recovery.completed'
  | 'admin.user_disabled'
  | 'admin.user_enabled'
  | 'admin.role_changed'
  | 'admin.user_unlocked'
  | 'admin.sessions_revoked';

@Injectable()
export class AuditService {
  constructor(@InjectRepository(AuditLog) private readonly repo: Repository<AuditLog>) {}

  async log(event: AuditEvent, opts: { userId?: string | null; actorId?: string | null; ip?: string | null; detail?: Record<string, unknown> }) {
    await this.repo.insert({
      event,
      userId: opts.userId ?? null,
      actorId: opts.actorId ?? opts.userId ?? null,
      ip: opts.ip ?? null,
      detail: (opts.detail ?? null) as never,
    });
  }
}
