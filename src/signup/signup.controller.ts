import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request, Response } from 'express';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../common/audit.service';
import { SignupCompleteDto, SignupStartDto, TokenDto } from '../common/dto';
import { AppError } from '../common/errors';
import { MailService } from '../common/mail.service';
import { PasswordService } from '../common/password.service';
import { SessionsService } from '../common/sessions.service';
import { SettingsService } from '../common/settings.service';
import { clientIp, maskEmail, minutesFromNow, normaliseEmail, randomToken, sha256 } from '../common/util';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { EmailToken, User } from '../entities';
import { ApiErrors, MessageDto, NextStepDto, SignupVerifyDto } from '../common/api-docs';

const SAME_RESPONSE = { message: "If this email can be used, we've sent a confirmation link. It expires in 15 minutes." };

@ApiTags('Sign-up')
@Controller('signup')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class SignupController {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(EmailToken) private readonly tokens: Repository<EmailToken>,
    private readonly dataSource: DataSource,
    private readonly mail: MailService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly settings: SettingsService,
  ) {}

  @Post('start')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'US-01: start sign-up and email a confirm link (TheBridge emails only)' })
  @ApiResponse({ status: 202, type: MessageDto })
  @ApiErrors('EMAIL_DOMAIN')
  async start(@Body() dto: SignupStartDto, @Req() req: Request) {
    const email = normaliseEmail(dto.email);
    const domain = email.split('@')[1];
    if (!(await this.settings.current()).allowedEmailDomains.includes(domain)) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'EMAIL_DOMAIN', 'Use your TheBridge work email address.');
    }
    // S5: cooldown per address, so nobody can flood a colleague's inbox. Same response either way.
    if (await this.inCooldown(email)) {
      await this.audit.log('mail.cooldown', { ip: clientIp(req), detail: { email: maskEmail(email) } });
      return SAME_RESPONSE;
    }
    const existing = await this.users.findOne({ where: { email } });
    if (existing?.enrolled) {
      // Same response either way (US-01); the owner gets a heads-up instead of a link.
      await this.mail.send({
        kind: 'signup',
        to: email,
        subject: 'Someone tried to sign up with your email',
        text: 'Someone started a Bridge Gatehouse sign-up with this email, but you already have an account. If this was you, sign in instead. If not, you can ignore this email.',
      });
      return SAME_RESPONSE;
    }
    const token = randomToken();
    await this.tokens.insert({
      tokenHash: sha256(token),
      email,
      name: dto.name.trim(),
      purpose: 'signup',
      expiresAt: minutesFromNow(this.config.emailLinkMinutes),
    });
    const link = `${this.config.origins[0]}/signup/confirm?token=${token}`;
    // O1: MailService.send never throws; a failed send is logged and the response stays the same.
    await this.mail.send({
      kind: 'signup',
      to: email,
      subject: 'Confirm your email for Bridge Gatehouse',
      text: `Hi ${dto.name.trim()},\n\nConfirm your email to finish setting up your Bridge Gatehouse vault:\n${link}\n\nThis link works once and expires in ${this.config.emailLinkMinutes} minutes.`,
    });
    await this.audit.log('signup.started', { ip: clientIp(req), detail: { email: maskEmail(email) } });
    return SAME_RESPONSE;
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-02: check a confirm link before the password step' })
  @ApiErrors('LINK_INVALID', 'LINK_EXPIRED')
  @ApiResponse({ status: 200, type: SignupVerifyDto })
  async verify(@Body() dto: TokenDto) {
    const row = await this.findUsable(dto.token);
    return { email: row.email, name: row.name, kdfParams: this.config.kdfDefaults };
  }

  @Post('complete')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'US-03: create the account; returns an enrolment session for Face ID set-up' })
  @ApiResponse({ status: 201, type: NextStepDto })
  @ApiErrors('LINK_INVALID', 'LINK_EXPIRED', 'LINK_USED', 'ACCOUNT_EXISTS', 'KDF_PARAMS', 'BAD_PROOF', 'COMPANY_COPY_REQUIRED', 'BUSY')
  async complete(@Body() dto: SignupCompleteDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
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
      // A sign-up that never finished Face ID set-up is replaced.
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
        }),
      );
    });

    const { csrfToken } = await this.sessions.start(user.id, 'enrol', req, res);
    await this.audit.log('signup.completed', { userId: user.id, ip: clientIp(req) });
    return { next: 'register_passkey', csrfToken, user: { id: user.id, email: user.email, name: user.name } };
  }

  private async inCooldown(email: string): Promise<boolean> {
    const { perMinute, perDay } = this.config.signupMail;
    const [minute, day] = await Promise.all([
      this.mail.countSince(email, 'signup', new Date(Date.now() - 60_000)),
      this.mail.countSince(email, 'signup', new Date(Date.now() - 24 * 3600_000)),
    ]);
    return minute >= perMinute || day >= perDay;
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
