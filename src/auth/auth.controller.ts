import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, Req, Res } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { ApiResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request, Response } from 'express';
import { Repository } from 'typeorm';
import { AuditService } from '../common/audit.service';
import { Auth, RequireSession } from '../common/auth.guard';
import { EmailDto, PasswordSignInDto, WebAuthnResponseDto } from '../common/dto';
import { AppError, accountLocked, invalidCredentials } from '../common/errors';
import { LockoutService } from '../common/lockout.service';
import { PasswordService } from '../common/password.service';
import { ResolvedSession, SessionsService } from '../common/sessions.service';
import { clientIp, normaliseEmail } from '../common/util';
import { WebAuthnService } from '../common/webauthn.service';
import { Passkey, User } from '../entities';
import { ApiErrors, EndedDto, NextStepDto, PreloginDto, SessionInfoDto, SignInDto, WebAuthnOptionsDto } from '../common/api-docs';

/**
 * Two-step sign-in (SR-02): password first, then passkey. A correct password only ever
 * produces a partial session; nothing in the vault opens until the passkey step passes.
 */
@ApiTags('Sign-in and sessions')
@Controller('auth')
export class AuthController {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Passkey) private readonly passkeys: Repository<Passkey>,
    private readonly passwords: PasswordService,
    private readonly lockout: LockoutService,
    private readonly sessions: SessionsService,
    private readonly webauthn: WebAuthnService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('prelogin')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Get the salt and Argon2id settings to derive the password proof' })
  @ApiResponse({ status: 200, type: PreloginDto })
  async prelogin(@Body() dto: EmailDto) {
    const email = normaliseEmail(dto.email);
    const user = await this.users.findOne({ where: { email } });
    if (user?.enrolled) return { salt: user.salt, kdfParams: user.kdfParams };
    // Unknown emails get a stable fake salt, so the answer looks the same.
    return { salt: this.passwords.fakeSalt(email), kdfParams: this.config.kdfDefaults };
  }

  @Post('password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sign-in step 1 (US-05): password proof; returns a partial session' })
  @ApiResponse({ status: 200, type: NextStepDto })
  @ApiErrors('INVALID_CREDENTIALS', 'ACCOUNT_LOCKED', 'TOO_MANY_ATTEMPTS', 'BUSY', 'BAD_PROOF')
  async password(@Body() dto: PasswordSignInDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    // SC1: refuse cheaply when the Argon2 queue is full: before any database work or lockout attempt.
    this.passwords.assertCapacity();
    const email = normaliseEmail(dto.email);
    const ip = clientIp(req);
    const found = await this.users.findOne({ where: { email } });
    // Unfinished sign-ups and disabled accounts look exactly like unknown emails.
    const user = found?.enrolled && found.active ? found : null;
    // S3: reserve the attempt BEFORE checking, so parallel guesses can't outrun the counter.
    const ticket = await this.lockout.reserve('signin', user?.id ?? null, email);
    let ok: boolean;
    try {
      ok = await this.passwords.verifyProof(user?.authHash ?? null, dto.authProof);
    } catch (err) {
      if (user) await this.lockout.release(ticket, user.id); // BUSY: the guess was never checked
      throw err;
    }
    if (!ok || !user) {
      const lockedUntil = await this.lockout.failed(ticket, user?.id ?? null, email, ip);
      if (user) await this.audit.log('signin.password_failed', { userId: user.id, ip });
      throw lockedUntil ? accountLocked(lockedUntil) : invalidCredentials();
    }
    // Only failures count toward the lockout (SR-06); a right password gives its attempt back.
    await this.lockout.release(ticket, user.id);

    const { csrfToken } = await this.sessions.start(user.id, 'partial', req, res);
    await this.audit.log('signin.password_ok', { userId: user.id, ip });
    return { next: 'passkey', csrfToken };
  }

  @Post('passkey/options')
  @HttpCode(HttpStatus.OK)
  @RequireSession('partial')
  @ApiOperation({ summary: 'Sign-in step 2, part 1: passkey challenge (QR / phone allowed)' })
  @ApiResponse({ status: 200, type: WebAuthnOptionsDto })
  async passkeyOptions(@Auth() auth: ResolvedSession) {
    const passkeys = await this.passkeys.find({ where: { userId: auth.user.id } });
    return this.webauthn.authenticationOptions('signin', { passkeys, userId: auth.user.id, sessionId: auth.session.id });
  }

  @Post('passkey')
  @HttpCode(HttpStatus.OK)
  @RequireSession('partial')
  @ApiOperation({ summary: 'Sign-in step 2 (US-06): verify Face ID; returns a full session and the wrapped vault key' })
  @ApiResponse({ status: 200, type: SignInDto })
  @ApiErrors('PASSKEY_FAILED', 'ACCOUNT_LOCKED', 'TOO_MANY_ATTEMPTS')
  async passkey(@Body() dto: WebAuthnResponseDto, @Auth() auth: ResolvedSession, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const ip = clientIp(req);
    const user = auth.user;
    const ticket = await this.lockout.reserve('signin', user.id, user.email);

    const response = dto.response as never as { id?: string; response?: { clientDataJSON?: string } };
    const challenge = await this.webauthn.consumeFor(dto.response as never, 'signin');
    const passkey = typeof response.id === 'string'
      ? await this.passkeys.findOne({ where: { credentialId: response.id, userId: user.id } })
      : null;
    const valid =
      challenge && passkey && challenge.sessionId === auth.session.id
        ? await this.webauthn.verifyAuthentication(dto.response as never, passkey, challenge.challenge)
        : { ok: false as const };

    if (!valid.ok || !passkey) {
      await this.audit.log('signin.passkey_failed', { userId: user.id, ip });
      const lockedUntil = await this.lockout.failed(ticket, user.id, user.email, ip);
      if (lockedUntil) {
        await this.sessions.end(auth.session.id);
        this.sessions.clearCookie(res);
        throw accountLocked(lockedUntil);
      }
      throw new AppError(HttpStatus.UNAUTHORIZED, 'PASSKEY_FAILED', 'Face ID check failed. Try again.');
    }

    await this.passkeys.update({ id: passkey.id }, { signCount: String(valid.newCounter), lastUsedAt: new Date() });
    await this.lockout.reset('signin', user.id);
    await this.users.update({ id: user.id }, { lastLoginAt: new Date() });
    const { csrfToken } = await this.sessions.replace(auth.session, 'full', req, res, { stepUp: true });
    await this.audit.log('signin.completed', { userId: user.id, ip, detail: { device: passkey.deviceName } });
    return {
      csrfToken,
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      vault: { wrappedKeyPw: user.wrappedKeyPw, salt: user.salt, kdfParams: user.kdfParams },
    };
  }

  @Get('session')
  @RequireSession('partial', 'enrol', 'full')
  @ApiOperation({ summary: 'Current session (stage, CSRF token, user)' })
  @ApiResponse({ status: 200, type: SessionInfoDto })
  session(@Auth() auth: ResolvedSession) {
    const { user, session } = auth;
    return {
      stage: session.stage,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireSession('partial', 'enrol', 'full')
  @ApiOperation({ summary: 'Sign out here (US-08)' })
  @ApiResponse({ status: 204, description: 'Signed out; the cookie is cleared' })
  async logout(@Auth() auth: ResolvedSession, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.sessions.end(auth.session.id);
    this.sessions.clearCookie(res);
    await this.audit.log('signout', { userId: auth.user.id, ip: clientIp(req) });
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @RequireSession('full')
  @ApiOperation({ summary: 'Sign out everywhere (US-08)' })
  @ApiResponse({ status: 200, type: EndedDto })
  async logoutAll(@Auth() auth: ResolvedSession, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const ended = await this.sessions.endAll(auth.user.id);
    this.sessions.clearCookie(res);
    await this.audit.log('signout.everywhere', { userId: auth.user.id, ip: clientIp(req), detail: { ended } });
    return { ended };
  }
}
