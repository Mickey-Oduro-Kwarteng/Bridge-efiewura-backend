import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AppError } from '../common/errors';
import { RequestContext } from '../common/request-context';
import { maskEmail, minutesFromNow, normaliseEmail, randomToken, sha256 } from '../common/util';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { SignupCompleteDto } from '../dtos';
import { EmailToken, User } from '../models';
import { AuditService } from './audit.service';
import { MailService } from './mail.service';
import { PasswordService } from './password.service';
import { IssuedSession, SessionsService } from './sessions.service';
import { SettingsService } from './settings.service';

/** Sign-up (US-01 to US-03): work email -> emailed link (once, 15 minutes) -> password -> signed in. */
@Injectable()
export class SignupService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(EmailToken) private readonly tokens: Repository<EmailToken>,
    private readonly dataSource: DataSource,
    private readonly mail: MailService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * US-01: emails a confirm link. The caller answers the same way whatever happens here, so
   * nobody can learn which emails have accounts.
   */
  async start(rawEmail: string, rawName: string, ctx: RequestContext): Promise<void> {
    const email = normaliseEmail(rawEmail);
    const domain = email.split('@')[1];
    if (!(await this.settings.current()).allowedEmailDomains.includes(domain)) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'EMAIL_DOMAIN', 'Use your TheBridge work email address.');
    }
    // S5: cooldown per address, so nobody can flood a colleague's inbox.
    if (await this.mail.overLimit(email, 'signup')) {
      await this.audit.log('mail.cooldown', { ip: ctx.ip, detail: { email: maskEmail(email) } });
      return;
    }
    const existing = await this.users.findOne({ where: { email } });
    if (existing?.enrolled) {
      // The owner gets a heads-up instead of a link.
      await this.mail.send({
        kind: 'signup',
        to: email,
        subject: 'Someone tried to sign up with your email',
        text: 'Someone started a Bridge Gatehouse sign-up with this email, but you already have an account. If this was you, sign in instead. If not, you can ignore this email.',
      });
      return;
    }
    const name = rawName.trim();
    const token = randomToken();
    await this.tokens.insert({
      tokenHash: sha256(token),
      email,
      name,
      purpose: 'signup',
      expiresAt: minutesFromNow(this.config.emailLinkMinutes),
    });
    const link = `${this.config.origins[0]}/signup/confirm?token=${token}`;
    // O1: MailService.send never throws; a failed send is logged and the response stays the same.
    await this.mail.send({
      kind: 'signup',
      to: email,
      subject: 'Confirm your email for Bridge Gatehouse',
      text: `Hi ${name},\n\nConfirm your email to finish setting up your Bridge Gatehouse vault:\n${link}\n\nThis link works once and expires in ${this.config.emailLinkMinutes} minutes.`,
    });
    await this.audit.log('signup.started', { ip: ctx.ip, detail: { email: maskEmail(email) } });
  }

  /** US-02: the link is valid and unused. */
  verify(token: string): Promise<EmailToken> {
    return this.findUsable(token);
  }

  /**
   * US-03: creates the account and signs the person in. The emailed link has just proved the
   * mailbox and the password was just set: the same two factors as sign-in (password + emailed code).
   */
  async complete(dto: SignupCompleteDto, ctx: RequestContext): Promise<{ user: User; issued: IssuedSession }> {
    const kdfParams = this.passwords.assertKdfParams(dto.kdfParams);
    // SR-12: when a company recovery key is set up, every vault must have a company copy.
    if (this.config.recoveryPublicKeyPem && !dto.wrappedKeyCompany) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'COMPANY_COPY_REQUIRED', 'Encrypt the vault key to the company recovery key from /config and send it as wrappedKeyCompany.');
    }
    const authHash = await this.passwords.hashProof(dto.authProof);
    const row = await this.findUsable(dto.token);

    const user = await this.dataSource.transaction(async (tx) => {
      // The link works once (US-02): only one request can flip used=false -> true.
      const claimed = await tx.update(EmailToken, { id: row.id, used: false }, { used: true });
      if (!claimed.affected) throw new AppError(HttpStatus.GONE, 'LINK_USED', 'This link has already been used.');
      const existing = await tx.findOne(User, { where: { email: row.email! } });
      if (existing?.enrolled) throw new AppError(HttpStatus.CONFLICT, 'ACCOUNT_EXISTS', 'This account is already set up. Sign in instead.');
      // A sign-up left unfinished before emailed codes replaced Face ID is replaced.
      if (existing) await tx.delete(User, { id: existing.id });
      return tx.save(
        tx.create(User, {
          email: row.email!,
          name: row.name ?? row.email!.split('@')[0],
          authHash,
          kdfParams,
          salt: dto.salt,
          wrappedKeyPw: dto.wrappedKeyPw,
          wrappedKeyCompany: dto.wrappedKeyCompany ?? null,
          enrolled: true,
          lastLoginAt: new Date(),
        }),
      );
    });

    // Counts as a fresh check for 5 minutes (SR-09), as the confirm link was just used.
    const issued = await this.sessions.start(user.id, 'full', ctx, { stepUp: true });
    await this.audit.log('signup.completed', { userId: user.id, ip: ctx.ip });
    return { user, issued };
  }

  private async findUsable(token: string): Promise<EmailToken> {
    const row = await this.tokens.findOne({ where: { tokenHash: sha256(token), purpose: 'signup' } });
    if (!row || row.used) throw new AppError(HttpStatus.BAD_REQUEST, 'LINK_INVALID', 'This link is not valid. Start sign-up again.');
    if (row.expiresAt.getTime() < Date.now()) {
      throw new AppError(HttpStatus.GONE, 'LINK_EXPIRED', 'This link has expired. We can send you a new one.', { email: row.email });
    }
    return row;
  }
}
