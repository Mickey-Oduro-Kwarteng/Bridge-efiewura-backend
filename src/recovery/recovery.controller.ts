import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../common/audit.service';
import { RecoveryCompleteDto, WebAuthnResponseDto } from '../common/dto';
import { AppError, accountLocked } from '../common/errors';
import { LockoutService } from '../common/lockout.service';
import { MailService } from '../common/mail.service';
import { PasswordService } from '../common/password.service';
import { SessionsService } from '../common/sessions.service';
import { clientIp, minutesFromNow, randomToken, sha256 } from '../common/util';
import { WebAuthnService } from '../common/webauthn.service';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { Passkey, RecoveryRequest, User } from '../entities';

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
  options() {
    return this.webauthn.authenticationOptions('recovery', {});
  }

  @Post('passkey/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check Face ID; returns the passkey vault key backup and a one-time recovery token' })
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
  async complete(@Body() dto: RecoveryCompleteDto, @Req() req: Request) {
    const ip = clientIp(req);
    const kdfParams = this.passwords.assertKdfParams(dto.kdfParams);
    const authHash = await this.passwords.hashProof(dto.authProof);

    const user = await this.dataSource.transaction(async (tx) => {
      const request = await tx.findOne(RecoveryRequest, {
        where: { tokenHash: sha256(dto.recoveryToken), status: 'started' },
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
    // SR-13 (build: to the local test inbox): tell the staff member and IT.
    const when = new Date().toUTCString();
    // O1: the reset is already saved. MailService.send never throws, so a mail outage can't turn it into an error.
    await this.mail.send({
      kind: 'security_alert',
      to: user.email,
      subject: 'Your Bridge Gatehouse password was reset',
      text: `Your master password was reset with Face ID on ${when} from IP ${ip ?? 'unknown'}.\nAll your other sessions were signed out.\n\nIf this wasn't you, contact IT straight away.`,
    });
    await this.mail.send({
      kind: 'it_alert',
      to: this.config.itAlertEmail,
      subject: 'Gatehouse recovery completed',
      text: `A Face ID password recovery was completed for ${user.email} on ${when} from IP ${ip ?? 'unknown'}.`,
    });
    return { ok: true, next: 'sign_in' };
  }
}
