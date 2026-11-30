import { Injectable, Logger } from '@nestjs/common';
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
  | 'recovery.locked'
  | 'recovery.passkey_failed'
  | 'mail.cooldown'
  | 'security.not_me'
  | 'stepup.completed'
  | 'stepup.failed'
  | 'passkey.renamed'
  | 'passkey.removed'
  | 'password.changed'
  | 'session.ended'
  | 'vault.purged'
  | 'recovery.device_started'
  | 'recovery.device_verified'
  | 'recovery.full_started'
  | 'recovery.full_requested'
  | 'recovery.full_approved'
  | 'recovery.full_rejected'
  | 'admin.settings_changed'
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
  private readonly logger = new Logger('Audit');
  constructor(@InjectRepository(AuditLog) private readonly repo: Repository<AuditLog>) {}

  async log(event: AuditEvent, opts: { userId?: string | null; actorId?: string | null; ip?: string | null; detail?: Record<string, unknown> }) {
    // O3: security events also go to the app log, so they reach log search and alerting. IDs only, no emails.
    this.logger.log({ msg: 'audit', event, userId: opts.userId ?? null, actorId: opts.actorId ?? null, ip: opts.ip ?? null });
    await this.repo.insert({
      event,
      userId: opts.userId ?? null,
      actorId: opts.actorId ?? opts.userId ?? null,
      ip: opts.ip ?? null,
      detail: (opts.detail ?? null) as never,
    });
  }
}
