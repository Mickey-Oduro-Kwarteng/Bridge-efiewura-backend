import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppError } from '../common/errors';
import { RequestContext } from '../common/request-context';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { RecoveryRequest, User } from '../models';
import { AuditService } from './audit.service';
import { MailService } from './mail.service';
import { RecoveryKeyClient } from './recovery-key.client';

/** One row of the admin's recovery list. */
export interface AdminRecoveryRow {
  id: string;
  status: string;
  ip: string | null;
  createdAt: Date;
  expiresAt: Date;
  decidedAt: Date | null;
  reason: string | null;
  userId: string;
  email: string;
  name: string;
}

/**
 * Full-recovery approvals (GH-16). One admin approves, with a fresh emailed-code check, and
 * never for their own account. Approval asks the separate recovery-key service to
 * re-encrypt the vault key to the staff member's one-off browser key: the admin never sees it.
 */
@Injectable()
export class AdminRecoveriesService {
  constructor(
    @InjectRepository(RecoveryRequest) private readonly requests: Repository<RecoveryRequest>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly recoveryKeys: RecoveryKeyClient,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  list(status: string): Promise<AdminRecoveryRow[]> {
    return this.requests
      .createQueryBuilder('r')
      .innerJoin(User, 'u', 'u.id = r.user_id')
      .select(['r.id AS id', 'r.status AS status', 'r.ip AS ip', 'r.created_at AS "createdAt"', 'r.expires_at AS "expiresAt"', 'r.decided_at AS "decidedAt"', 'r.decision_reason AS "reason"'])
      .addSelect(['u.id AS "userId"', 'u.email AS "email"', 'u.name AS "name"'])
      .where("r.type = 'full' AND r.status = :status", { status })
      .orderBy('r.created_at', 'DESC')
      .limit(200)
      .getRawMany<AdminRecoveryRow>();
  }

  async approve(id: string, adminId: string, ctx: RequestContext): Promise<void> {
    const { request, user } = await this.pending(id, adminId);
    const rewrapped = await this.recoveryKeys.rewrap(user.wrappedKeyCompany!, request.recipientPublicKey!, request.id);
    const updated = await this.requests.update(
      { id, status: 'pending_approval' },
      { status: 'approved', rewrappedKey: rewrapped, decidedBy: adminId, decidedAt: new Date() },
    );
    if (!updated.affected) throw new AppError(HttpStatus.CONFLICT, 'ALREADY_DECIDED', 'Someone already decided this request.');
    await this.audit.log('recovery.full_approved', { userId: user.id, actorId: adminId, ip: ctx.ip, detail: { requestId: id } });
    await this.mail.send({
      kind: 'security_alert',
      to: user.email,
      subject: 'Your Bridge Gatehouse recovery was approved',
      text: `Hi ${user.name},\n\nAn admin approved your vault recovery. Go back to the same browser where you started it to set a new master password. The request expires on ${request.expiresAt?.toUTCString()}.`,
    });
  }

  async reject(id: string, adminId: string, reason: string | undefined, ctx: RequestContext): Promise<void> {
    const { user } = await this.pending(id, adminId);
    // The token is kept so the person's browser can see "rejected" and the reason (POST /recovery/full/status)
    // until the request's normal expiry. It can't do anything else: completing needs an approved request.
    const updated = await this.requests.update(
      { id, status: 'pending_approval' },
      { status: 'rejected', decidedBy: adminId, decidedAt: new Date(), decisionReason: reason ?? null },
    );
    if (!updated.affected) throw new AppError(HttpStatus.CONFLICT, 'ALREADY_DECIDED', 'Someone already decided this request.');
    await this.audit.log('recovery.full_rejected', { userId: user.id, actorId: adminId, ip: ctx.ip, detail: { requestId: id, reason: reason ?? null } });
    await this.mail.send({
      kind: 'security_alert',
      to: user.email,
      subject: 'Your Bridge Gatehouse recovery was not approved',
      text: `Hi ${user.name},\n\nAn admin did not approve your vault recovery.${reason ? `\nReason: ${reason}` : ''}\nContact IT (${this.config.itAlertEmail}) if you need help.`,
    });
  }

  private async pending(id: string, adminId: string) {
    const request = await this.requests.findOne({ where: { id, type: 'full' } });
    if (!request) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Recovery request not found.');
    if (request.userId === adminId) throw new AppError(HttpStatus.FORBIDDEN, 'SELF_APPROVAL', 'Another admin must decide on your own recovery.');
    if (request.status !== 'pending_approval') throw new AppError(HttpStatus.CONFLICT, 'ALREADY_DECIDED', `This request is ${request.status}.`);
    if (!request.expiresAt || request.expiresAt.getTime() < Date.now()) throw new AppError(HttpStatus.GONE, 'RECOVERY_EXPIRED', 'This request has expired.');
    const user = await this.users.findOneByOrFail({ id: request.userId });
    if (!user.wrappedKeyCompany) throw new AppError(HttpStatus.CONFLICT, 'NO_COMPANY_KEY', 'This account has no company recovery copy.');
    return { request, user };
  }
}
