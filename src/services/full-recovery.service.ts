import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AppError } from '../common/errors';
import { RequestContext } from '../common/request-context';
import { minutesFromNow, normaliseEmail, randomToken, sha256 } from '../common/util';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { RecoveryCompleteDto } from '../dtos';
import { EmailToken, RecoveryRequest, User } from '../models';
import { parseRecipientKey } from '../recovery-key-service/server';
import { AlertsService } from './alerts.service';
import { AuditService } from './audit.service';
import { MailService } from './mail.service';
import { PasswordService } from './password.service';
import { RecoveryKeyClient } from './recovery-key.client';
import { SessionsService } from './sessions.service';

/**
 * Full recovery (US-24, SR-12, GH-16): password AND every device lost.
 *
 *  1. start    staff enters their email; a 15-minute link is emailed
 *  2. verify   the link + a one-off RSA public key made in this browser -> request waits for an admin
 *  3.          one admin approves (code step-up; see AdminRecoveriesService). The separate recovery-key
 *              service re-encrypts the vault key from its company copy to the browser's one-off key.
 *  4. status   the browser polls; once approved it gets the re-encrypted key and opens it locally
 *  5. complete the browser sets a new master password; every session ends; the person signs in
 *              again with the new password and an emailed code
 */
@Injectable()
export class FullRecoveryService {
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

  /** Step 1. The caller answers the same way whatever happens here (except when not set up at all). */
  async start(rawEmail: string, ctx: RequestContext): Promise<void> {
    const email = normaliseEmail(rawEmail);
    if (!this.recoveryKeys.available) {
      throw new AppError(HttpStatus.SERVICE_UNAVAILABLE, 'RECOVERY_SERVICE_UNAVAILABLE', 'Full recovery is not set up. Contact IT.');
    }
    const user = await this.users.findOne({ where: { email } });
    if (!user?.enrolled || !user.active || !user.wrappedKeyCompany) return;
    if (await this.mail.overLimit(email, 'recovery_link')) return;
    const token = randomToken();
    await this.emailTokens.insert({ tokenHash: sha256(token), userId: user.id, email, purpose: 'full_recovery', expiresAt: minutesFromNow(this.config.emailLinkMinutes) });
    await this.mail.send({
      kind: 'recovery_link',
      to: email,
      subject: 'Recover your Bridge Gatehouse vault',
      text: `Hi ${user.name},\n\nSomeone asked to recover your vault because the master password and every device were lost. If that was you, open this link on the device you will use from now on:\n${this.config.origins[0]}/recover/full?token=${token}\n\nAn admin has to approve the request before you can continue. The link works once and expires in ${this.config.emailLinkMinutes} minutes. If this wasn't you, ignore this email and tell IT.`,
    });
    await this.audit.log('recovery.full_started', { userId: user.id, ip: ctx.ip });
  }

  /** Step 2: creates a request for an admin to approve, and tells the admins. */
  async verify(token: string, recipientPublicKey: string, ctx: RequestContext): Promise<{ requestId: string; recoveryToken: string; expiresAt: Date }> {
    try {
      parseRecipientKey(recipientPublicKey);
    } catch {
      throw new AppError(HttpStatus.BAD_REQUEST, 'BAD_PUBLIC_KEY', 'The one-off key must be an RSA-OAEP public key of 2048 bits or more (SPKI, base64).');
    }
    const row = await this.emailTokens.findOne({ where: { tokenHash: sha256(token), purpose: 'full_recovery' } });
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
      ip: ctx.ip,
      recipientPublicKey,
    });
    const requestId = identifiers[0].id as string;
    await this.audit.log('recovery.full_requested', { userId: user.id, ip: ctx.ip, detail: { requestId } });
    await this.alerts.send(user, 'recovery_requested', { ip: ctx.ip, extra: 'An admin must approve it before anything changes.' });
    const admins = await this.users.find({ where: { role: 'admin', active: true, enrolled: true } });
    for (const admin of admins.filter((a) => a.id !== user.id)) {
      await this.mail.send({
        kind: 'admin_notice',
        to: admin.email,
        subject: 'Gatehouse: a full recovery needs your approval',
        text: `${user.name} (${user.email}) asked for a full recovery (password and all devices lost) from IP ${ctx.ip ?? 'unknown'}.\nCheck with them in person or by phone before approving: ${this.config.origins[0]}/admin/recoveries\nThe request expires on ${expiresAt.toUTCString()}.`,
      });
    }
    return { requestId, recoveryToken, expiresAt };
  }

  /** Step 4: the request, for as long as it is valid. */
  async status(recoveryToken: string): Promise<RecoveryRequest> {
    const r = await this.requests.findOne({ where: { tokenHash: sha256(recoveryToken), type: 'full' } });
    if (!r || !r.expiresAt || r.expiresAt.getTime() < Date.now()) {
      throw new AppError(HttpStatus.GONE, 'RECOVERY_EXPIRED', 'This recovery request is not valid or has expired. Start again.');
    }
    return r;
  }

  /** Step 5: new master password; every session ends. */
  async complete(dto: RecoveryCompleteDto, ctx: RequestContext): Promise<void> {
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
      return tx.findOneByOrFail(User, { id: r.userId });
    });
    const ended = await this.sessions.endAll(user.id);
    await this.audit.log('recovery.completed', { userId: user.id, ip: ctx.ip, detail: { type: 'full', sessionsEnded: ended } });
    await this.alerts.send(user, 'recovery_completed', { ip: ctx.ip, extra: 'Your vault was recovered with the company recovery key. All sessions were signed out.' });
  }
}
