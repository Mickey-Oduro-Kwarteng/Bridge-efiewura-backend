import { Body, Controller, Get, HttpCode, HttpStatus, Post, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ApiErrors } from '../common/api-docs';
import { Auth, RequireSession } from '../common/auth.guard';
import { AppError } from '../common/errors';
import { Ctx, RequestContext } from '../common/request-context';
import { SessionCookie } from '../common/session-cookie';
import { EmailDto, OtpCodeDto, PasswordSignInDto } from '../dtos';
import { AuthService } from '../services/auth.service';
import { ResolvedSession } from '../services/sessions.service';
import {
  EndedDto,
  OtpSentDto,
  PasswordOkDto,
  passwordOkView,
  PreloginDto,
  preloginView,
  SessionInfoDto,
  sessionInfoView,
  SignInDto,
  signInView,
} from '../views';

@ApiTags('Sign-in and sessions')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookie: SessionCookie,
  ) {}

  @Post('prelogin')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Get the salt and Argon2id settings to derive the password proof' })
  @ApiResponse({ status: 200, type: PreloginDto })
  async prelogin(@Body() dto: EmailDto) {
    const { salt, kdfParams } = await this.auth.prelogin(dto.email);
    return preloginView(salt, kdfParams);
  }

  @Post('password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sign-in step 1 (US-05): password proof. Returns a partial session and emails a 6-digit code' })
  @ApiResponse({ status: 200, type: PasswordOkDto })
  @ApiErrors('INVALID_CREDENTIALS', 'ACCOUNT_LOCKED', 'TOO_MANY_ATTEMPTS', 'BUSY', 'BAD_PROOF')
  async password(@Body() dto: PasswordSignInDto, @Ctx() ctx: RequestContext, @Res({ passthrough: true }) res: Response) {
    const { issued, sent } = await this.auth.password(dto.email, dto.authProof, ctx);
    this.cookie.set(res, issued);
    return passwordOkView(issued.csrfToken, sent);
  }

  @Post('code/resend')
  @HttpCode(HttpStatus.OK)
  @RequireSession('partial')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sign-in step 2: email a new code (the old one stops working)' })
  @ApiResponse({ status: 200, type: OtpSentDto })
  @ApiErrors('OTP_COOLDOWN', 'OTP_LIMIT')
  resend(@Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext) {
    return this.auth.resendCode(auth, ctx);
  }

  @Post('code')
  @HttpCode(HttpStatus.OK)
  @RequireSession('partial')
  @ApiOperation({ summary: 'Sign-in step 2 (US-06): the emailed code. Returns a full session and the wrapped vault key' })
  @ApiResponse({ status: 200, type: SignInDto })
  @ApiErrors('OTP_INVALID', 'OTP_EXPIRED', 'ACCOUNT_LOCKED', 'TOO_MANY_ATTEMPTS')
  async code(@Body() dto: OtpCodeDto, @Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext, @Res({ passthrough: true }) res: Response) {
    try {
      const issued = await this.auth.code(auth, dto.code, ctx);
      this.cookie.set(res, issued);
      return signInView(issued.csrfToken, auth.user);
    } catch (err) {
      // A lockout also ended the session: drop its cookie.
      if (err instanceof AppError && (err.getResponse() as { code?: string }).code === 'ACCOUNT_LOCKED') this.cookie.clear(res);
      throw err;
    }
  }

  @Get('session')
  @RequireSession('partial', 'full')
  @ApiOperation({ summary: 'Current session (stage, CSRF token, user)' })
  @ApiResponse({ status: 200, type: SessionInfoDto })
  session(@Auth() auth: ResolvedSession) {
    return sessionInfoView(auth);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireSession('partial', 'full')
  @ApiOperation({ summary: 'Sign out here (US-08)' })
  @ApiResponse({ status: 204, description: 'Signed out; the cookie is cleared' })
  async logout(@Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(auth, ctx);
    this.cookie.clear(res);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @RequireSession('full')
  @ApiOperation({ summary: 'Sign out everywhere (US-08)' })
  @ApiResponse({ status: 200, type: EndedDto })
  async logoutAll(@Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext, @Res({ passthrough: true }) res: Response) {
    const ended = await this.auth.logoutAll(auth, ctx);
    this.cookie.clear(res);
    return { ended };
  }
}
