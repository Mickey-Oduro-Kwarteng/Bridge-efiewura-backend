import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request, Response } from 'express';
import { AlertsService } from '../common/alerts.service';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../common/audit.service';
import { DeviceRecoveryVerifyDto, EmailDto, RecoveryCompleteDto, WebAuthnResponseDto } from '../common/dto';
import { AppError, accountLocked, invalidCredentials } from '../common/errors';
import { LockoutService } from '../common/lockout.service';
import { MailService } from '../common/mail.service';
import { PasswordService } from '../common/password.service';
import { SessionsService } from '../common/sessions.service';
import { clientIp, minutesFromNow, normaliseEmail, randomToken, sha256 } from '../common/util';
import { WebAuthnService } from '../common/webauthn.service';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { EmailToken, Passkey, RecoveryRequest, User } from '../entities';
import { ApiErrors, MessageDto, NextStepDto, RecoveryCompletedDto, RecoveryVerifiedDto, WebAuthnOptionsDto } from '../common/api-docs';

const FAILED = () => new AppError(HttpStatus.UNAUTHORIZED, 'RECOVERY_FAILED', 'Face ID check failed. Try again or use another recovery option.');

/**
 * Forgot password with a registered device (US-22, SR-10).
 * Face ID on a registered passkey releases that passkey's backup copy of the vault key
 * (still encrypted; only the browser holding the passkey can open it) and a one-time
 * recovery token. The browser then sets a new master password and re-wraps the same
 * vault key, so every item stays readable.
 */
@ApiTags('Recovery')
@Controller('recovery')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class RecoveryController {
  constructor(
    @InjectRepository(Passkey) private readonly passkeys: Repository<Passkey>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(RecoveryRequest) private readonly requests: Repository<RecoveryRequest>,
    @InjectRepository(EmailToken) private readonly emailTokens: Repository<EmailToken>,
    private readonly alerts: AlertsService,
    private readonly dataSource: DataSource,
    private readonly webauthn: WebAuthnService,
    private readonly passwords: PasswordService,
    private readonly lockout: LockoutService,
    private readonly sessions: SessionsService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('passkey/options')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start Face ID recovery (no email needed: the passkey says who you are)' })
  @ApiResponse({ status: 200, type: WebAuthnOptionsDto })
  options() {
    return this.webauthn.authenticationOptions('recovery', {});
  }

  @Post('passkey/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check Face ID; returns the passkey vault key backup and a one-time recovery token' })
  @ApiResponse({ status: 200, type: RecoveryVerifiedDto })
  @ApiErrors('RECOVERY_FAILED', 'ACCOUNT_LOCKED', 'TOO_MANY_ATTEMPTS')
  async verify(@Body() dto: WebAuthnResponseDto, @Req() req: Request) {
    const ip = clientIp(req);
    const credentialId = (dto.response as { id?: unknown }).id;
    const challenge = await this.webauthn.consumeFor(dto.response as never, 'recovery');
    const passkey = typeof credentialId === 'string'
      ? await this.passkeys.findOne({ where: { credentialId }, relations: { user: true } })
      : null;
    if (!challenge || !passkey || !passkey.user.active || !passkey.user.enrolled) throw FAILED();

    const user = passkey.user;
    // S4: recovery has its own counter. Wrong passwords for this email never block Face ID recovery.
    const ticket = await this.lockout.reserve('recovery', user.id, user.email);
    const valid = await this.webauthn.verifyAuthentication(dto.response as never, passkey, challenge.challenge);
    if (!valid.ok) {
      await this.audit.log('recovery.passkey_failed', { userId: user.id, ip });
      const lockedUntil = await this.lockout.failed(ticket, user.id, user.email, ip);
      throw lockedUntil ? accountLocked(lockedUntil) : FAILED();
    }
    await this.lockout.reset('recovery', user.id);

    await this.passkeys.update({ id: passkey.id }, { signCount: String(valid.newCounter), lastUsedAt: new Date() });
    const token = randomToken();
    await this.requests.insert({
      userId: user.id,
      type: 'passkey',
      status: 'started',
      tokenHash: sha256(token),
      expiresAt: minutesFromNow(this.config.recoveryTokenMinutes),
      ip,
    });
    await this.audit.log('recovery.passkey_verified', { userId: user.id, ip, detail: { device: passkey.deviceName } });
    return {
      recoveryToken: token,
      expiresInMinutes: this.config.recoveryTokenMinutes,
      email: user.email,
      wrappedKeyPasskey: passkey.wrappedKeyPasskey,
      kdfParams: this.config.kdfDefaults,
    };
  }

  @Post('complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Set the new master password after recovery; ends all sessions' })
  @ApiErrors('RECOVERY_EXPIRED', 'KDF_PARAMS', 'BUSY')
  @ApiResponse({ status: 200, type: RecoveryCompletedDto })
  async complete(@Body() dto: RecoveryCompleteDto, @Req() req: Request) {
    const ip = clientIp(req);
    const kdfParams = this.passwords.assertKdfParams(dto.kdfParams);
    const authHash = await this.passwords.hashProof(dto.authProof);

    const user = await this.dataSource.transaction(async (tx) => {
      const request = await tx.findOne(RecoveryRequest, {
        where: { tokenHash: sha256(dto.recoveryToken), status: 'started', type: 'passkey' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!request || !request.expiresAt || request.expiresAt.getTime() < Date.now()) {
        throw new AppError(HttpStatus.GONE, 'RECOVERY_EXPIRED', 'This recovery has expired. Start again with Face ID.');
      }
      await tx.update(RecoveryRequest, { id: request.id }, { status: 'completed', completedAt: new Date(), tokenHash: null });
      await tx.update(User, { id: request.userId }, {
        authHash,
        kdfParams,
        salt: dto.salt,
        wrappedKeyPw: dto.wrappedKeyPw,
        failedAttempts: 0,
        lockedUntil: null,
        recoveryFailedAttempts: 0,
        recoveryLockedUntil: null,
      });
      return tx.findOneByOrFail(User, { id: request.userId });
    });

    const ended = await this.sessions.endAll(user.id);
    await this.audit.log('recovery.completed', { userId: user.id, ip, detail: { type: 'passkey', sessionsEnded: ended } });
    // SR-13: tell the staff member (with a "This wasn't me" link) and IT. Never fails the saved reset (O1).
    await this.alerts.send(user, 'recovery_completed', { ip, extra: 'Your master password was reset with Face ID. All your other sessions were signed out.' });
    return { ok: true, next: 'sign_in' };
  }

  // ---------- US-23 / SR-11: lost device, password still known ----------

  @Post('device/start')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'US-23: lost my device but know my password. Emails a 15-minute link' })
  @ApiResponse({ status: 202, type: MessageDto })
  async deviceStart(@Body() dto: EmailDto, @Req() req: Request) {
    const email = normaliseEmail(dto.email);
    const same = { message: "If this email has an account, we've sent a link. It expires in 15 minutes." };
    const user = await this.users.findOne({ where: { email } });
    if (!user?.enrolled || !user.active) return same;
    const { perMinute, perDay } = this.config.signupMail;
    const [minute, day] = await Promise.all([
      this.mail.countSince(email, 'recovery_link', new Date(Date.now() - 60_000)),
      this.mail.countSince(email, 'recovery_link', new Date(Date.now() - 24 * 3600_000)),
    ]);
    if (minute >= perMinute || day >= perDay) return same;
    const token = randomToken();
    await this.emailTokens.insert({
      tokenHash: sha256(token),
      userId: user.id,
      email,
      purpose: 'device_recovery',
      expiresAt: minutesFromNow(this.config.emailLinkMinutes),
    });
    await this.mail.send({
      kind: 'recovery_link',
      to: email,
      subject: 'Add a new device to Bridge Gatehouse',
      text: `Hi ${user.name},\n\nSomeone asked to add a new device to your vault because the old one was lost. If that was you, open this link and enter your master password:\n${this.config.origins[0]}/recover/device?token=${token}\n\nThe link works once and expires in ${this.config.emailLinkMinutes} minutes. If this wasn't you, ignore this email: nothing changes without your master password.`,
    });
    await this.audit.log('recovery.device_started', { userId: user.id, ip: clientIp(req) });
    return same;
  }

  @Post('device/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-23: emailed link + master password proof. Returns an enrolment session to register the new device' })
  @ApiResponse({ status: 200, type: NextStepDto })
  @ApiErrors('LINK_INVALID', 'LINK_EXPIRED', 'INVALID_CREDENTIALS', 'ACCOUNT_LOCKED', 'TOO_MANY_ATTEMPTS', 'BUSY')
  async deviceVerify(@Body() dto: DeviceRecoveryVerifyDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const ip = clientIp(req);
    const row = await this.emailTokens.findOne({ where: { tokenHash: sha256(dto.token), purpose: 'device_recovery' } });
    if (!row || row.used || !row.userId) throw new AppError(HttpStatus.BAD_REQUEST, 'LINK_INVALID', 'This link is not valid. Start again.');
    if (row.expiresAt.getTime() < Date.now()) throw new AppError(HttpStatus.GONE, 'LINK_EXPIRED', 'This link has expired. Start again.');
    const user = await this.users.findOneBy({ id: row.userId });
    if (!user?.active || !user.enrolled) throw new AppError(HttpStatus.BAD_REQUEST, 'LINK_INVALID', 'This link is not valid. Start again.');

    // The password check counts toward the normal sign-in lockout (SR-06).
    this.passwords.assertCapacity();
    const ticket = await this.lockout.reserve('signin', user.id, user.email);
    const ok = await this.passwords.verifyProof(user.authHash, dto.authProof);
    if (!ok) {
      await this.audit.log('signin.password_failed', { userId: user.id, ip, detail: { during: 'device_recovery' } });
      const lockedUntil = await this.lockout.failed(ticket, user.id, user.email, ip);
      throw lockedUntil ? accountLocked(lockedUntil) : invalidCredentials();
    }
    const claimed = await this.emailTokens.update({ id: row.id, used: false }, { used: true });
    if (!claimed.affected) throw new AppError(HttpStatus.BAD_REQUEST, 'LINK_INVALID', 'This link has already been used.');
    await this.lockout.release(ticket, user.id);

    await this.requests.insert({ userId: user.id, type: 'device', status: 'completed', ip, completedAt: new Date() });
    const { csrfToken } = await this.sessions.start(user.id, 'enrol', req, res);
    await this.audit.log('recovery.device_verified', { userId: user.id, ip });
    await this.alerts.send(user, 'recovery_completed', { ip, extra: 'Your email link and master password were used to start adding a new device.' });
    return {
      next: 'register_passkey',
      csrfToken,
      vault: { wrappedKeyPw: user.wrappedKeyPw, salt: user.salt, kdfParams: user.kdfParams },
    };
  }
}
