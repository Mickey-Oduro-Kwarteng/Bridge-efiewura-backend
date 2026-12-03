import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { accountLocked, invalidCredentials } from '../common/errors';
import { RequestContext } from '../common/request-context';
import { normaliseEmail } from '../common/util';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { KdfParams, User } from '../models';
import { AuditService } from './audit.service';
import { LockoutService } from './lockout.service';
import { OtpSent, OtpService } from './otp.service';
import { PasswordService } from './password.service';
import { IssuedSession, ResolvedSession, SessionsService } from './sessions.service';

/**
 * Two-step sign-in (SR-02): password first, then a 6-digit code emailed to the work address.
 * A correct password only ever produces a partial session; nothing in the vault opens until
 * the code step passes.
 */
@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly passwords: PasswordService,
    private readonly lockout: LockoutService,
    private readonly sessions: SessionsService,
    private readonly otp: OtpService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Salt and Argon2id settings. Unknown emails get a stable fake salt, so the answer looks the same. */
  async prelogin(rawEmail: string): Promise<{ salt: string; kdfParams: KdfParams }> {
    const email = normaliseEmail(rawEmail);
    const user = await this.users.findOne({ where: { email } });
    if (user?.enrolled) return { salt: user.salt, kdfParams: user.kdfParams };
    return { salt: this.passwords.fakeSalt(email), kdfParams: this.config.kdfDefaults };
  }

  /** Step 1 (US-05): password proof -> partial session, and the code is emailed. */
  async password(rawEmail: string, authProof: string, ctx: RequestContext): Promise<{ issued: IssuedSession; sent: OtpSent }> {
    // SC1: refuse cheaply when the Argon2 queue is full: before any database work or lockout attempt.
    this.passwords.assertCapacity();
    const email = normaliseEmail(rawEmail);
    const found = await this.users.findOne({ where: { email } });
    // Unfinished sign-ups and disabled accounts look exactly like unknown emails.
    const user = found?.enrolled && found.active ? found : null;
    // S3: reserve the attempt BEFORE checking, so parallel guesses can't outrun the counter.
    const ticket = await this.lockout.reserve('signin', user?.id ?? null, email);
    let ok: boolean;
    try {
      ok = await this.passwords.verifyProof(user?.authHash ?? null, authProof);
    } catch (err) {
      if (user) await this.lockout.release(ticket, user.id); // BUSY: the guess was never checked
      throw err;
    }
    if (!ok || !user) {
      const lockedUntil = await this.lockout.failed(ticket, user?.id ?? null, email, ctx.ip);
      if (user) await this.audit.log('signin.password_failed', { userId: user.id, ip: ctx.ip });
      throw lockedUntil ? accountLocked(lockedUntil) : invalidCredentials();
    }
    // Only failures count toward the lockout (SR-06); a right password gives its attempt back.
    await this.lockout.release(ticket, user.id);

    const issued = await this.sessions.start(user.id, 'partial', ctx);
    await this.audit.log('signin.password_ok', { userId: user.id, ip: ctx.ip });
    const sent = await this.otp.send('signin', { session: issued.session, user }, ctx);
    return { issued, sent };
  }

  /** A new code, if the first one didn't arrive. */
  resendCode(auth: ResolvedSession, ctx: RequestContext): Promise<OtpSent> {
    return this.otp.send('signin', auth, ctx);
  }

  /** Step 2 (US-06): the emailed code -> full session (counts as a fresh step-up). */
  async code(auth: ResolvedSession, code: string, ctx: RequestContext): Promise<IssuedSession> {
    await this.otp.check('signin', auth, code, ctx, 'signin.otp_failed');
    await this.users.update({ id: auth.user.id }, { lastLoginAt: new Date() });
    const issued = await this.sessions.replace(auth.session, 'full', ctx, { stepUp: true });
    await this.audit.log('signin.completed', { userId: auth.user.id, ip: ctx.ip, detail: { device: ctx.userAgent?.slice(0, 120) ?? null } });
    return issued;
  }

  /** US-08: sign out here. */
  async logout(auth: ResolvedSession, ctx: RequestContext): Promise<void> {
    await this.sessions.end(auth.session.id);
    await this.audit.log('signout', { userId: auth.user.id, ip: ctx.ip });
  }

  /** US-08: sign out everywhere. Returns how many sessions ended. */
  async logoutAll(auth: ResolvedSession, ctx: RequestContext): Promise<number> {
    const ended = await this.sessions.endAll(auth.user.id);
    await this.audit.log('signout.everywhere', { userId: auth.user.id, ip: ctx.ip, detail: { ended } });
    return ended;
  }
}
