import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomInt } from 'crypto';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { AppError, accountLocked } from '../common/errors';
import { RequestContext } from '../common/request-context';
import { hmac, maskEmail, minutesFromNow, safeEqual } from '../common/util';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { OtpCode, OtpPurpose } from '../models';
import { AlertsService } from './alerts.service';
import { AuditEvent, AuditService } from './audit.service';
import { LockoutService } from './lockout.service';
import { MailService } from './mail.service';
import { ResolvedSession, SessionsService } from './sessions.service';

export const OTP_MINUTES = 10;
export const OTP_MAX_TRIES = 5;
export const OTP_RESEND_SECONDS = 30;
/** Codes one session may ask for, per purpose, per hour. */
export const OTP_MAX_SENDS = 5;

export interface OtpSent {
  sentTo: string;
  expiresInMinutes: number;
  resendAfterSeconds: number;
}

const TEXT: Record<OtpPurpose, { subject: string; what: string }> = {
  signin: { subject: 'Your Bridge Gatehouse sign-in code', what: 'finish signing in' },
  step_up: { subject: 'Your Bridge Gatehouse confirmation code', what: 'confirm a sensitive change (password, admin action)' },
};

/**
 * Emailed one-time codes: the second step of sign-in (SR-02) and the fresh check before
 * sensitive actions (SR-09). A code is 6 digits, works once, only for the session and purpose it
 * was sent for, for 10 minutes, and dies after 5 wrong tries. Only an HMAC of it is stored.
 * Wrong codes count toward the sign-in lockout (SR-06); when it locks, the session ends too.
 */
@Injectable()
export class OtpService {
  constructor(
    @InjectRepository(OtpCode) private readonly codes: Repository<OtpCode>,
    private readonly mail: MailService,
    private readonly lockout: LockoutService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    private readonly alerts: AlertsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Emails a new code and cancels any earlier one for this session and purpose. */
  async send(purpose: OtpPurpose, auth: ResolvedSession, ctx: RequestContext): Promise<OtpSent> {
    const { user, session } = auth;
    // Codes that were used successfully don't count: the limits are there to stop inbox flooding.
    const recent = (
      await this.codes.find({
        where: { sessionId: session.id, purpose, createdAt: MoreThan(new Date(Date.now() - 3600_000)) },
        order: { createdAt: 'DESC' },
      })
    ).filter((c) => !OtpService.wasUsed(c));
    const waited = recent[0] ? (Date.now() - recent[0].createdAt.getTime()) / 1000 : Infinity;
    if (waited < OTP_RESEND_SECONDS) {
      throw new AppError(HttpStatus.TOO_MANY_REQUESTS, 'OTP_COOLDOWN', 'A code was just sent. Wait a moment before asking for another.', {
        retryAfterSeconds: Math.ceil(OTP_RESEND_SECONDS - waited),
      });
    }
    if (recent.length >= OTP_MAX_SENDS) {
      throw new AppError(HttpStatus.TOO_MANY_REQUESTS, 'OTP_LIMIT', purpose === 'signin' ? 'Too many codes sent. Sign in again later.' : 'Too many codes sent. Try again later.');
    }

    // Cancel the earlier code: marked like a code killed by wrong tries, so it never counts as used.
    await this.codes.update({ sessionId: session.id, purpose, usedAt: IsNull() }, { usedAt: new Date(), attempts: OTP_MAX_TRIES });
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.codes.insert({
      userId: user.id,
      sessionId: session.id,
      purpose,
      codeHash: this.hash(session.id, purpose, code),
      expiresAt: minutesFromNow(OTP_MINUTES),
    });
    await this.mail.send({
      kind: 'otp',
      to: user.email,
      subject: TEXT[purpose].subject,
      text: [
        `Hi ${user.name},`,
        '',
        `Your code to ${TEXT[purpose].what} is:`,
        '',
        `    ${code}`,
        '',
        `It works once and expires in ${OTP_MINUTES} minutes. Never share it: Bridge staff and IT will never ask for it.`,
        `Requested from IP ${ctx.ip ?? 'unknown'}${ctx.userAgent ? ` (${ctx.userAgent.slice(0, 120)})` : ''}.`,
        '',
        "If this wasn't you, someone knows your master password. Press \"This wasn't me\" to sign out everywhere and tell IT, then change your password:",
        await this.alerts.notMeLink(user),
      ].join('\n'),
    });
    await this.audit.log(purpose === 'signin' ? 'signin.otp_sent' : 'stepup.otp_sent', { userId: user.id, ip: ctx.ip });
    return { sentTo: maskEmail(user.email), expiresInMinutes: OTP_MINUTES, resendAfterSeconds: OTP_RESEND_SECONDS };
  }

  /** Checks a code. Throws OTP_EXPIRED, OTP_INVALID, or ACCOUNT_LOCKED after ending the session. */
  async check(purpose: OtpPurpose, auth: ResolvedSession, code: string, ctx: RequestContext, failedEvent: AuditEvent): Promise<void> {
    const { user, session } = auth;
    // S3: reserve the attempt before checking, so parallel guesses can't outrun the lockout counter.
    const ticket = await this.lockout.reserve('signin', user.id, user.email);
    const live = await this.codes.findOne({
      where: { sessionId: session.id, purpose, usedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      order: { createdAt: 'DESC' },
    });
    if (!live) {
      await this.lockout.release(ticket, user.id); // nothing was guessed
      throw new AppError(HttpStatus.GONE, 'OTP_EXPIRED', 'This code has expired or was replaced. Ask for a new one.');
    }

    if (!safeEqual(live.codeHash, this.hash(session.id, purpose, code))) {
      // Count the try; the 5th wrong one kills the code.
      const [row] = await this.codes.query(
        `UPDATE otp_code SET attempts = attempts + 1,
                used_at = CASE WHEN attempts + 1 >= $2 THEN now() ELSE used_at END
          WHERE id = $1 RETURNING attempts`,
        [live.id, OTP_MAX_TRIES],
      );
      const attempts = (row?.[0] ?? row)?.attempts ?? OTP_MAX_TRIES;
      await this.audit.log(failedEvent, { userId: user.id, ip: ctx.ip });
      const lockedUntil = await this.lockout.failed(ticket, user.id, user.email, ctx.ip);
      if (lockedUntil) {
        await this.sessions.end(session.id);
        throw accountLocked(lockedUntil);
      }
      throw new AppError(HttpStatus.UNAUTHORIZED, 'OTP_INVALID', 'That code is not right. Check the email and try again.', {
        triesLeft: Math.max(0, OTP_MAX_TRIES - attempts),
      });
    }

    // Works once, even if the same right code is sent twice at the same moment.
    const used = await this.codes.update({ id: live.id, usedAt: IsNull() }, { usedAt: new Date() });
    if (!used.affected) {
      await this.lockout.release(ticket, user.id);
      throw new AppError(HttpStatus.GONE, 'OTP_EXPIRED', 'This code was already used. Ask for a new one.');
    }
    await this.lockout.reset('signin', user.id);
  }

  /** Housekeeping: codes are kept a day (the send limit looks back an hour), then deleted. */
  async purgeOld(): Promise<void> {
    await this.codes.createQueryBuilder().delete().where(`created_at < now() - interval '1 day'`).execute();
  }

  /** Used successfully. Replaced codes and codes killed by wrong tries are marked with attempts = OTP_MAX_TRIES. */
  private static wasUsed(c: OtpCode): boolean {
    return !!c.usedAt && c.attempts < OTP_MAX_TRIES;
  }

  private hash(sessionId: string, purpose: OtpPurpose, code: string): string {
    return hmac(this.config.serverSecret, `otp:${sessionId}:${purpose}:${code.trim()}`).toString('hex');
  }
}
