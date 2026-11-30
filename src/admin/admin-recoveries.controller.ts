import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../common/audit.service';
import { Auth, RequireAdmin, RequireStepUp } from '../common/auth.guard';
import { AdminRecoveryDecisionDto } from '../common/dto';
import { AppError } from '../common/errors';
import { MailService } from '../common/mail.service';
import { RecoveryKeyClient } from '../common/recovery-key.client';
import { ResolvedSession } from '../common/sessions.service';
import { clientIp } from '../common/util';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { RecoveryRequest, User } from '../entities';
import { AdminRecoveryDto, ApiErrors, DecisionDto } from '../common/api-docs';

/**
 * Full-recovery approvals (GH-16). One admin approves, with a fresh Face ID check, and
 * never for their own account. Approval asks the separate recovery-key service to
 * re-encrypt the vault key to the staff member's one-off browser key: the admin never sees it.
 */
@ApiTags('Admin')
@Controller('admin/recoveries')
@RequireAdmin()
export class AdminRecoveriesController {
  constructor(
    @InjectRepository(RecoveryRequest) private readonly requests: Repository<RecoveryRequest>,
    private readonly dataSource: DataSource,
    private readonly recoveryKeys: RecoveryKeyClient,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  @ApiQuery({ name: 'status', required: false, enum: ['pending_approval', 'approved', 'rejected', 'completed', 'expired'] })
  @ApiOperation({ summary: 'Full-recovery requests (default: waiting for approval)' })
  @ApiResponse({ status: 200, type: [AdminRecoveryDto] })
  async list(@Query('status') status = 'pending_approval') {
    const rows = await this.requests
      .createQueryBuilder('r')
      .innerJoin(User, 'u', 'u.id = r.user_id')
      .select(['r.id AS id', 'r.status AS status', 'r.ip AS ip', 'r.created_at AS "createdAt"', 'r.expires_at AS "expiresAt"', 'r.decided_at AS "decidedAt"', 'r.decision_reason AS "reason"'])
      .addSelect(['u.id AS "userId"', 'u.email AS "email"', 'u.name AS "name"'])
      .where("r.type = 'full' AND r.status = :status", { status })
      .orderBy('r.created_at', 'DESC')
      .limit(200)
      .getRawMany();
    return rows;
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequireStepUp()
  @ApiOperation({ summary: 'Approve a full recovery. Needs Face ID in the last 5 minutes; not for your own account' })
  @ApiErrors('SELF_APPROVAL', 'ALREADY_DECIDED', 'RECOVERY_EXPIRED', 'NO_COMPANY_KEY', 'NOT_FOUND', 'RECOVERY_SERVICE_UNAVAILABLE')
  @ApiResponse({ status: 200, type: DecisionDto })
  async approve(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession, @Req() req: Request) {
    const ip = clientIp(req);
    const { request, user } = await this.pending(id, auth.user.id);
    const rewrapped = await this.recoveryKeys.rewrap(user.wrappedKeyCompany!, request.recipientPublicKey!, request.id);
    const updated = await this.requests.update(
      { id, status: 'pending_approval' },
      { status: 'approved', rewrappedKey: rewrapped, decidedBy: auth.user.id, decidedAt: new Date() },
    );
    if (!updated.affected) throw new AppError(HttpStatus.CONFLICT, 'ALREADY_DECIDED', 'Someone already decided this request.');
    await this.audit.log('recovery.full_approved', { userId: user.id, actorId: auth.user.id, ip, detail: { requestId: id } });
    await this.mail.send({
      kind: 'security_alert',
      to: user.email,
      subject: 'Your Bridge Gatehouse recovery was approved',
      text: `Hi ${user.name},\n\nAn admin approved your vault recovery. Go back to the same browser where you started it to set a new master password and Face ID. The request expires on ${request.expiresAt?.toUTCString()}.`,
    });
    return { id, status: 'approved' };
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequireStepUp()
  @ApiOperation({ summary: 'Reject a full recovery. Needs Face ID in the last 5 minutes' })
  @ApiErrors('SELF_APPROVAL', 'ALREADY_DECIDED', 'RECOVERY_EXPIRED', 'NOT_FOUND')
  @ApiResponse({ status: 200, type: DecisionDto })
  async reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminRecoveryDecisionDto, @Auth() auth: ResolvedSession, @Req() req: Request) {
    const { user } = await this.pending(id, auth.user.id);
    const updated = await this.requests.update(
      { id, status: 'pending_approval' },
      { status: 'rejected', tokenHash: null, decidedBy: auth.user.id, decidedAt: new Date(), decisionReason: dto.reason ?? null },
    );
    if (!updated.affected) throw new AppError(HttpStatus.CONFLICT, 'ALREADY_DECIDED', 'Someone already decided this request.');
    await this.audit.log('recovery.full_rejected', { userId: user.id, actorId: auth.user.id, ip: clientIp(req), detail: { requestId: id, reason: dto.reason ?? null } });
    await this.mail.send({
      kind: 'security_alert',
      to: user.email,
      subject: 'Your Bridge Gatehouse recovery was not approved',
      text: `Hi ${user.name},\n\nAn admin did not approve your vault recovery.${dto.reason ? `\nReason: ${dto.reason}` : ''}\nContact IT (${this.config.itAlertEmail}) if you need help.`,
    });
    return { id, status: 'rejected' };
  }

  private async pending(id: string, adminId: string) {
    const request = await this.requests.findOne({ where: { id, type: 'full' } });
    if (!request) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Recovery request not found.');
    if (request.userId === adminId) throw new AppError(HttpStatus.FORBIDDEN, 'SELF_APPROVAL', 'Another admin must decide on your own recovery.');
    if (request.status !== 'pending_approval') throw new AppError(HttpStatus.CONFLICT, 'ALREADY_DECIDED', `This request is ${request.status}.`);
    if (!request.expiresAt || request.expiresAt.getTime() < Date.now()) throw new AppError(HttpStatus.GONE, 'RECOVERY_EXPIRED', 'This request has expired.');
    const user = await this.dataSource.getRepository(User).findOneByOrFail({ id: request.userId });
    if (!user.wrappedKeyCompany) throw new AppError(HttpStatus.CONFLICT, 'NO_COMPANY_KEY', 'This account has no company recovery copy.');
    return { request, user };
  }
}
