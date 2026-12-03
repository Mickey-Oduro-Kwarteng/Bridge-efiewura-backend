import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AppError, accountLocked, invalidCredentials } from '../common/errors';
import { RequestContext } from '../common/request-context';
import { minutesFromNow, normaliseEmail, randomToken, sha256 } from '../common/util';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { RecoveryCompleteDto } from '../dtos';
import { EmailToken, Passkey, RecoveryRequest, User } from '../models';
import { AlertsService } from './alerts.service';
import { AuditService } from './audit.service';
import { LockoutService } from './lockout.service';
import { MailService } from './mail.service';
import { PasswordService } from './password.service';
import { IssuedSession, SessionsService } from './sessions.service';
import { WebAuthnService } from './webauthn.service';

const FAILED = () => new AppError(HttpStatus.UNAUTHORIZED, 'RECOVERY_FAILED', 'Face ID check failed. Try again or use another recovery option.');

/**
 * Forgot password with a registered device (US-22, SR-10).
 * Face ID on a registered passkey releases that passkey's backup copy of the vault key
 * (still encrypted; only the browser holding the passkey can open it) and a one-time
 * recovery token. The browser then sets a new master password and re-wraps the same
 * vault key, so every item stays readable.
 *
 * Lost device, password still known (US-23, SR-11): emailed link + master password
 * give an enrolment session to register the new device.
 */
@Injectable()
export class RecoveryService {
  constructor(
    @InjectRepository(Passkey) private readonly passkeys: Repository<Passkey>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(RecoveryRequest) private readonly requests: Repository<RecoveryRequest>,
    @InjectRepository(EmailToken) private readonly emailTokens: Repository<EmailToken>,
    private readonly dataSource: DataSource,
    private readonly alerts: AlertsService,
    private readonly webauthn: WebAuthnService,
    private readonly passwords: PasswordService,
    private readonly lockout: LockoutService,
    private readonly sessions: SessionsService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** No email needed: the passkey says who you are. */
  passkeyOptions() {
    return this.webauthn.authenticationOptions('recovery', {});
  }

  /** US-22: Face ID check. Returns the user, the passkey that passed, and a one-time recovery token. */
  async verifyPasskey(response: Record<string, unknown>, ctx: RequestContext): Promise<{ user: User; passkey: Passkey; token: string }> {
    const credentialId = (response as { id?: unknown }).id;
    const challenge = await this.webauthn.consumeFor(response as never, 'recovery');
    const passkey = typeof credentialId === 'string'
      ? await this.passkeys.findOne({ where: { credentialId }, relations: { user: true } })
      : null;
    if (!challenge || !passkey || !passkey.user.active || !passkey.user.enrolled) throw FAILED();

    const user = passkey.user;
    // S4: recovery has its own counter. Wrong passwords for this email never block Face ID recovery.
    const ticket = await this.lockout.reserve('recovery', user.id, user.email);
    const valid = await this.webauthn.verifyAuthentication(response as never, passkey, challenge.challenge);
    if (!valid.ok) {
      await this.audit.log('recovery.passkey_failed', { userId: user.id, ip: ctx.ip });
      const lockedUntil = await this.lockout.failed(ticket, user.id, user.email, ctx.ip);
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
      ip: ctx.ip,
    });
    await this.audit.log('recovery.passkey_verified', { userId: user.id, ip: ctx.ip, detail: { device: passkey.deviceName } });
    return { user, passkey, token };
  }

  /** US-22: sets the new master password and ends every session. */
  async completePasskey(dto: RecoveryCompleteDto, ctx: RequestContext): Promise<void> {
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
    await this.audit.log('recovery.completed', { userId: user.id, ip: ctx.ip, detail: { type: 'passkey', sessionsEnded: ended } });
    // SR-13: tell the staff member (with a "This wasn't me" link) and IT. Never fails the saved reset (O1).
    await this.alerts.send(user, 'recovery_completed', { ip: ctx.ip, extra: 'Your master password was reset with Face ID. All your other sessions were signed out.' });
  }

  /** US-23: emails a 15-minute link. The caller answers the same way whatever happens here. */
  async startDevice(rawEmail: string, ctx: RequestContext): Promise<void> {
    const email = normaliseEmail(rawEmail);
    const user = await this.users.findOne({ where: { email } });
    if (!user?.enrolled || !user.active) return;
    if (await this.mail.overLimit(email, 'recovery_link')) return;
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
    await this.audit.log('recovery.device_started', { userId: user.id, ip: ctx.ip });
  }

  /** US-23: emailed link + master password proof -> enrolment session to register the new device. */
  async verifyDevice(token: string, authProof: string, ctx: RequestContext): Promise<{ user: User; issued: IssuedSession }> {
    const row = await this.emailTokens.findOne({ where: { tokenHash: sha256(token), purpose: 'device_recovery' } });
    if (!row || row.used || !row.userId) throw new AppError(HttpStatus.BAD_REQUEST, 'LINK_INVALID', 'This link is not valid. Start again.');
    if (row.expiresAt.getTime() < Date.now()) throw new AppError(HttpStatus.GONE, 'LINK_EXPIRED', 'This link has expired. Start again.');
    const user = await this.users.findOneBy({ id: row.userId });
    if (!user?.active || !user.enrolled) throw new AppError(HttpStatus.BAD_REQUEST, 'LINK_INVALID', 'This link is not valid. Start again.');

    // The password check counts toward the normal sign-in lockout (SR-06).
    this.passwords.assertCapacity();
    const ticket = await this.lockout.reserve('signin', user.id, user.email);
    const ok = await this.passwords.verifyProof(user.authHash, authProof);
    if (!ok) {
      await this.audit.log('signin.password_failed', { userId: user.id, ip: ctx.ip, detail: { during: 'device_recovery' } });
      const lockedUntil = await this.lockout.failed(ticket, user.id, user.email, ctx.ip);
      throw lockedUntil ? accountLocked(lockedUntil) : invalidCredentials();
    }
    const claimed = await this.emailTokens.update({ id: row.id, used: false }, { used: true });
    if (!claimed.affected) throw new AppError(HttpStatus.BAD_REQUEST, 'LINK_INVALID', 'This link has already been used.');
    await this.lockout.release(ticket, user.id);

    await this.requests.insert({ userId: user.id, type: 'device', status: 'completed', ip: ctx.ip, completedAt: new Date() });
    const issued = await this.sessions.start(user.id, 'enrol', ctx);
    await this.audit.log('recovery.device_verified', { userId: user.id, ip: ctx.ip });
    await this.alerts.send(user, 'recovery_completed', { ip: ctx.ip, extra: 'Your email link and master password were used to start adding a new device.' });
    return { user, issued };
  }
}
