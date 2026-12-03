import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { AppError, accountLocked, invalidCredentials } from '../common/errors';
import { RequestContext } from '../common/request-context';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { ChangePasswordDto } from '../dtos';
import { ACTIVITY_EVENTS, AuditLog, Session, User } from '../models';
import { AlertsService } from './alerts.service';
import { AuditService } from './audit.service';
import { LockoutService } from './lockout.service';
import { OtpSent, OtpService } from './otp.service';
import { PasswordService } from './password.service';
import { ResolvedSession, SessionsService } from './sessions.service';

/** My account: profile, emailed-code step-up (SR-09), master password (US-20), sessions (US-21), activity (US-16). */
@Injectable()
export class AccountService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(AuditLog) private readonly auditLog: Repository<AuditLog>,
    private readonly otp: OtpService,
    private readonly sessions: SessionsService,
    private readonly passwords: PasswordService,
    private readonly lockout: LockoutService,
    private readonly audit: AuditService,
    private readonly alerts: AlertsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Whether the vault still needs a company recovery copy (GH-16). */
  needsCompanyCopy(user: User): boolean {
    // Accounts made before the company key was set up get a copy on their next password change.
    return !!this.config.recoveryPublicKeyPem && !user.wrappedKeyCompany;
  }

  /** SR-09: emails a code for a sensitive action. */
  sendStepUpCode(auth: ResolvedSession, ctx: RequestContext): Promise<OtpSent> {
    return this.otp.send('step_up', auth, ctx);
  }

  /** SR-09: a right code allows sensitive actions for 5 minutes. */
  async stepUp(auth: ResolvedSession, code: string, ctx: RequestContext): Promise<void> {
    await this.otp.check('step_up', auth, code, ctx, 'stepup.failed');
    await this.sessions.markStepUp(auth.session.id);
    await this.audit.log('stepup.completed', { userId: auth.user.id, ip: ctx.ip });
  }

  /**
   * US-20: proves the current password, saves the new one and ends every other session.
   * The vault key itself doesn't change, so items and the company copy stay valid.
   * Returns how many other sessions ended.
   */
  async changePassword(auth: ResolvedSession, dto: ChangePasswordDto, ctx: RequestContext): Promise<number> {
    const { user, session } = auth;
    const kdfParams = this.passwords.assertKdfParams(dto.kdfParams);
    if (this.config.recoveryPublicKeyPem && !user.wrappedKeyCompany && !dto.wrappedKeyCompany) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'COMPANY_COPY_REQUIRED', 'Encrypt the vault key to the company recovery key from /config and send it as wrappedKeyCompany.');
    }
    this.passwords.assertCapacity();
    const ticket = await this.lockout.reserve('signin', user.id, user.email);
    const ok = await this.passwords.verifyProof(user.authHash, dto.currentAuthProof);
    if (!ok) {
      const lockedUntil = await this.lockout.failed(ticket, user.id, user.email, ctx.ip);
      await this.audit.log('signin.password_failed', { userId: user.id, ip: ctx.ip, detail: { during: 'password_change' } });
      if (lockedUntil) {
        await this.sessions.end(session.id);
        throw accountLocked(lockedUntil);
      }
      throw invalidCredentials();
    }
    await this.lockout.release(ticket, user.id);
    const authHash = await this.passwords.hashProof(dto.authProof);
    await this.users.update(
      { id: user.id },
      {
        authHash,
        kdfParams,
        salt: dto.salt,
        wrappedKeyPw: dto.wrappedKeyPw,
        // Only fill a missing company copy; never let a session replace an existing one.
        ...(dto.wrappedKeyCompany && !user.wrappedKeyCompany ? { wrappedKeyCompany: dto.wrappedKeyCompany } : {}),
      },
    );
    const ended = await this.sessions.endAllExcept(user.id, session.id);
    await this.audit.log('password.changed', { userId: user.id, ip: ctx.ip, detail: { otherSessionsEnded: ended } });
    await this.alerts.send(user, 'password_changed', { ip: ctx.ip });
    return ended;
  }

  listSessions(userId: string): Promise<Session[]> {
    return this.sessions.listForUser(userId);
  }

  async endSession(auth: ResolvedSession, id: string, ctx: RequestContext): Promise<void> {
    if (!(await this.sessions.endOne(auth.user.id, id))) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Session not found.');
    await this.audit.log('session.ended', { userId: auth.user.id, ip: ctx.ip, detail: { current: id === auth.session.id } });
  }

  /** US-16: my sign-ins, failures, device and password changes, newest first. */
  async activity(userId: string, page: number, pageSize: number): Promise<{ rows: AuditLog[]; total: number }> {
    const [rows, total] = await this.auditLog.findAndCount({
      where: { userId, event: In([...ACTIVITY_EVENTS]) },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return { rows, total };
  }
}
