import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from '../models';

/** Audit events. Detail must never hold passwords, proofs, keys, tokens or vault data. */
export type AuditEvent =
  | 'signup.started'
  | 'signup.completed'
  | 'signin.password_ok'
  | 'signin.password_failed'
  | 'signin.otp_sent'
  | 'signin.otp_failed'
  | 'signin.completed'
  | 'account.locked'
  | 'recovery.locked'
  | 'mail.cooldown'
  | 'security.not_me'
  | 'stepup.otp_sent'
  | 'stepup.completed'
  | 'stepup.failed'
  | 'password.changed'
  | 'session.ended'
  | 'vault.purged'
  | 'recovery.full_started'
  | 'recovery.full_requested'
  | 'recovery.full_approved'
  | 'recovery.full_rejected'
  | 'admin.settings_changed'
  | 'signout'
  | 'signout.everywhere'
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
