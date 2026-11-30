import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request, Response } from 'express';
import { DataSource, Repository } from 'typeorm';
import { AlertsService } from '../common/alerts.service';
import { AuditService } from '../common/audit.service';
import { EmailDto, FullRecoveryVerifyDto, RecoveryCompleteDto, RecoveryTokenDto } from '../common/dto';
import { AppError } from '../common/errors';
import { MailService } from '../common/mail.service';
import { PasswordService } from '../common/password.service';
import { RecoveryKeyClient } from '../common/recovery-key.client';
import { SessionsService } from '../common/sessions.service';
import { clientIp, minutesFromNow, normaliseEmail, randomToken, sha256 } from '../common/util';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { EmailToken, Passkey, RecoveryRequest, User } from '../entities';
import { parseRecipientKey } from '../recovery-key-service/server';
import { ApiErrors, FullRecoveryRequestDto, FullRecoveryStatusDto, MessageDto, NextStepDto } from '../common/api-docs';

const notFound = () => new AppError(HttpStatus.GONE, 'RECOVERY_EXPIRED', 'This recovery request is not valid or has expired. Start again.');

/**
 * Full recovery (US-24, SR-12, GH-16): password AND every device lost.
 *
 *  1. start    staff enters their email; a 15-minute link is emailed
 *  2. verify   the link + a one-off RSA public key made in this browser -> request waits for an admin
 *  3.          one admin approves (Face ID step-up). The separate recovery-key service re-encrypts the
 *              vault key from its company copy to the browser's one-off key. Nobody else can open it.
 *  4. status   the browser polls; once approved it gets the re-encrypted key and opens it locally
 *  5. complete the browser sets a new master password; old devices are removed; an enrolment
 *              session lets it register this device's Face ID
 */
@ApiTags('Recovery')
@Controller('recovery/full')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class FullRecoveryController {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(EmailToken) private readonly emailTokens: Repository<EmailToken>,
    @InjectRepository(RecoveryRequest) private readonly requests: Repository<RecoveryRequest>,
    private readonly dataSource: DataSource,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
    private readonly mail: MailService,
    private readonly alerts: AlertsService,
    private readonly audit: AuditService,
    private readonly recoveryKeys: RecoveryKeyClient,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('start')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'US-24: lost password and every device. Emails a 15-minute link' })
  @ApiResponse({ status: 202, type: MessageDto })
  @ApiErrors('RECOVERY_SERVICE_UNAVAILABLE')
  async start(@Body() dto: EmailDto, @Req() req: Request) {
    const email = normaliseEmail(dto.email);
    const same = { message: "If this email has an account that can be recovered, we've sent a link. It expires in 15 minutes." };
    if (!this.recoveryKeys.available) {
      throw new AppError(HttpStatus.SERVICE_UNAVAILABLE, 'RECOVERY_SERVICE_UNAVAILABLE', 'Full recovery is not set up. Contact IT.');
    }
    const user = await this.users.findOne({ where: { email } });
    if (!user?.enrolled || !user.active || !user.wrappedKeyCompany) return same;
    const { perMinute, perDay } = this.config.signupMail;
    const [minute, day] = await Promise.all([
      this.mail.countSince(email, 'recovery_link', new Date(Date.now() - 60_000)),
      this.mail.countSince(email, 'recovery_link', new Date(Date.now() - 24 * 3600_000)),
    ]);
    if (minute >= perMinute || day >= perDay) return same;
    const token = randomToken();
    await this.emailTokens.insert({ tokenHash: sha256(token), userId: user.id, email, purpose: 'full_recovery', expiresAt: minutesFromNow(this.config.emailLinkMinutes) });
    await this.mail.send({
      kind: 'recovery_link',
      to: email,
      subject: 'Recover your Bridge Gatehouse vault',
      text: `Hi ${user.name},\n\nSomeone asked to recover your vault because the master password and every device were lost. If that was you, open this link on the device you will use from now on:\n${this.config.origins[0]}/recover/full?token=${token}\n\nAn admin has to approve the request before you can continue. The link works once and expires in ${this.config.emailLinkMinutes} minutes. If this wasn't you, ignore this email and tell IT.`,
    });
    await this.audit.log('recovery.full_started', { userId: user.id, ip: clientIp(req) });
    return same;
  }

  @Post('verify')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "US-24: link + the browser's one-off public key. Creates a request for an admin to approve" })
  @ApiResponse({ status: 201, type: FullRecoveryRequestDto })
  @ApiErrors('BAD_PUBLIC_KEY', 'LINK_INVALID', 'LINK_EXPIRED')
  async verify(@Body() dto: FullRecoveryVerifyDto, @Req() req: Request) {
    try {
      parseRecipientKey(dto.recipientPublicKey);
    } catch {
      throw new AppError(HttpStatus.BAD_REQUEST, 'BAD_PUBLIC_KEY', 'The one-off key must be an RSA-OAEP public key of 2048 bits or more (SPKI, base64).');
    }
    const ip = clientIp(req);
    const row = await this.emailTokens.findOne({ where: { tokenHash: sha256(dto.token), purpose: 'full_recovery' } });
    if (!row || row.used || !row.userId) throw new AppError(HttpStatus.BAD_REQUEST, 'LINK_INVALID', 'This link is not valid. Start again.');
    if (row.expiresAt.getTime() < Date.now()) throw new AppError(HttpStatus.GONE, 'LINK_EXPIRED', 'This link has expired. Start again.');
    const claimed = await this.emailTokens.update({ id: row.id, used: false }, { used: true });
    if (!claimed.affected) throw new AppError(HttpStatus.BAD_REQUEST, 'LINK_INVALID', 'This link has already been used.');
    const user = await this.users.findOneByOrFail({ id: row.userId });

    // One open request per person: a new one replaces any that is still waiting.
    await this.requests.update({ userId: user.id, type: 'full', status: 'pending_approval' }, { status: 'expired', tokenHash: null });
    const recoveryToken = randomToken();
    const expiresAt = minutesFromNow(this.config.fullRecoveryHours * 60);
    const { identifiers } = await this.requests.insert({
      userId: user.id,
      type: 'full',
      status: 'pending_approval',
      tokenHash: sha256(recoveryToken),
      expiresAt,
      ip,
      recipientPublicKey: dto.recipientPublicKey,
    });
    const requestId = identifiers[0].id as string;
    await this.audit.log('recovery.full_requested', { userId: user.id, ip, detail: { requestId } });
    await this.alerts.send(user, 'recovery_requested', { ip, extra: 'An admin must approve it before anything changes.' });
    const admins = await this.users.find({ where: { role: 'admin', active: true, enrolled: true } });
    for (const admin of admins.filter((a) => a.id !== user.id)) {
      await this.mail.send({
        kind: 'admin_notice',
        to: admin.email,
        subject: 'Gatehouse: a full recovery needs your approval',
        text: `${user.name} (${user.email}) asked for a full recovery (password and all devices lost) from IP ${ip ?? 'unknown'}.\nCheck with them in person or by phone before approving: ${this.config.origins[0]}/admin/recoveries\nThe request expires on ${expiresAt.toUTCString()}.`,
      });
    }
    return { requestId, recoveryToken, status: 'pending_approval', expiresAt };
  }

  @Post('status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-24: check the request. Once approved, returns the vault key encrypted to the one-off key' })
  @ApiResponse({ status: 200, type: FullRecoveryStatusDto })
  @ApiErrors('RECOVERY_EXPIRED')
  async status(@Body() dto: RecoveryTokenDto) {
    const r = await this.find(dto.recoveryToken);
    return {
      status: r.status,
      reason: r.status === 'rejected' ? r.decisionReason : null,
      rewrappedKey: r.status === 'approved' ? r.rewrappedKey : null,
      kdfParams: this.config.kdfDefaults,
      expiresAt: r.expiresAt,
    };
  }

  @Post('complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-24: set the new master password. Old devices are removed; returns an enrolment session to add Face ID' })
  @ApiResponse({ status: 200, type: NextStepDto })
  @ApiErrors('NOT_APPROVED', 'KDF_PARAMS', 'BUSY')
  async complete(@Body() dto: RecoveryCompleteDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const ip = clientIp(req);
    const kdfParams = this.passwords.assertKdfParams(dto.kdfParams);
    const authHash = await this.passwords.hashProof(dto.authProof);
    const user = await this.dataSource.transaction(async (tx) => {
      const r = await tx.findOne(RecoveryRequest, { where: { tokenHash: sha256(dto.recoveryToken), type: 'full' }, lock: { mode: 'pessimistic_write' } });
      if (!r || r.status !== 'approved' || !r.expiresAt || r.expiresAt.getTime() < Date.now()) {
        throw new AppError(HttpStatus.CONFLICT, 'NOT_APPROVED', 'This request is not approved (or has expired).');
      }
      await tx.update(RecoveryRequest, { id: r.id }, { status: 'completed', completedAt: new Date(), tokenHash: null, rewrappedKey: null });
      await tx.update(User, { id: r.userId }, {
        authHash,
        kdfParams,
        salt: dto.salt,
        wrappedKeyPw: dto.wrappedKeyPw,
        failedAttempts: 0,
        lockedUntil: null,
        recoveryFailedAttempts: 0,
        recoveryLockedUntil: null,
      });
      // The old devices were lost: remove them so a found phone can't be used for Face ID recovery.
      await tx.delete(Passkey, { userId: r.userId });
      return tx.findOneByOrFail(User, { id: r.userId });
    });
    const ended = await this.sessions.endAll(user.id);
    const { csrfToken } = await this.sessions.start(user.id, 'enrol', req, res);
    await this.audit.log('recovery.completed', { userId: user.id, ip, detail: { type: 'full', sessionsEnded: ended } });
    await this.alerts.send(user, 'recovery_completed', { ip, extra: 'Your vault was recovered with the company recovery key. Your old devices were removed.' });
    return { next: 'register_passkey', csrfToken };
  }

  private async find(token: string) {
    const r = await this.requests.findOne({ where: { tokenHash: sha256(token), type: 'full' } });
    if (!r || !r.expiresAt || r.expiresAt.getTime() < Date.now()) throw notFound();
    return r;
  }
}
