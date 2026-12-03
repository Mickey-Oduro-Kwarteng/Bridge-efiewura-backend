import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ApiErrors } from '../common/api-docs';
import { Ctx, RequestContext } from '../common/request-context';
import { SessionCookie } from '../common/session-cookie';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { SignupCompleteDto, SignupStartDto, TokenDto } from '../dtos';
import { SignupService } from '../services/signup.service';
import { MessageDto, SIGNUP_STARTED, SignupCompletedDto, signupCompletedView, SignupVerifyDto, signupVerifyView } from '../views';

@ApiTags('Sign-up')
@Controller('signup')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class SignupController {
  constructor(
    private readonly signup: SignupService,
    private readonly cookie: SessionCookie,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('start')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'US-01: start sign-up and email a confirm link (TheBridge emails only)' })
  @ApiResponse({ status: 202, type: MessageDto })
  @ApiErrors('EMAIL_DOMAIN')
  async start(@Body() dto: SignupStartDto, @Ctx() ctx: RequestContext) {
    await this.signup.start(dto.email, dto.name, ctx);
    return SIGNUP_STARTED;
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-02: check a confirm link before the password step' })
  @ApiErrors('LINK_INVALID', 'LINK_EXPIRED')
  @ApiResponse({ status: 200, type: SignupVerifyDto })
  async verify(@Body() dto: TokenDto) {
    return signupVerifyView(await this.signup.verify(dto.token), this.config.kdfDefaults);
  }

  @Post('complete')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'US-03: create the account and sign in (the confirm link + new password are the two factors)' })
  @ApiResponse({ status: 201, type: SignupCompletedDto })
  @ApiErrors('LINK_INVALID', 'LINK_EXPIRED', 'LINK_USED', 'ACCOUNT_EXISTS', 'KDF_PARAMS', 'BAD_PROOF', 'COMPANY_COPY_REQUIRED', 'BUSY')
  async complete(@Body() dto: SignupCompleteDto, @Ctx() ctx: RequestContext, @Res({ passthrough: true }) res: Response) {
    const { user, issued } = await this.signup.complete(dto, ctx);
    this.cookie.set(res, issued);
    return signupCompletedView(issued.csrfToken, user);
  }
}
