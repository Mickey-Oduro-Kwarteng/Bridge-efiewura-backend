import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ApiErrors } from '../common/api-docs';
import { Ctx, RequestContext } from '../common/request-context';
import { SessionCookie } from '../common/session-cookie';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { DeviceRecoveryVerifyDto, EmailDto, RecoveryCompleteDto, WebAuthnResponseDto } from '../dtos';
import { RecoveryService } from '../services/recovery.service';
import {
  DEVICE_RECOVERY_STARTED,
  deviceRecoveryVerifiedView,
  MessageDto,
  NextStepDto,
  RECOVERY_COMPLETED,
  RecoveryCompletedDto,
  RecoveryVerifiedDto,
  recoveryVerifiedView,
  WebAuthnOptionsDto,
} from '../views';

@ApiTags('Recovery')
@Controller('recovery')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class RecoveryController {
  constructor(
    private readonly recovery: RecoveryService,
    private readonly cookie: SessionCookie,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('passkey/options')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start Face ID recovery (no email needed: the passkey says who you are)' })
  @ApiResponse({ status: 200, type: WebAuthnOptionsDto })
  options() {
    return this.recovery.passkeyOptions();
  }

  @Post('passkey/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check Face ID; returns the passkey vault key backup and a one-time recovery token' })
  @ApiResponse({ status: 200, type: RecoveryVerifiedDto })
  @ApiErrors('RECOVERY_FAILED', 'ACCOUNT_LOCKED', 'TOO_MANY_ATTEMPTS')
  async verify(@Body() dto: WebAuthnResponseDto, @Ctx() ctx: RequestContext) {
    const { user, passkey, token } = await this.recovery.verifyPasskey(dto.response, ctx);
    return recoveryVerifiedView(token, this.config.recoveryTokenMinutes, user, passkey, this.config.kdfDefaults);
  }

  @Post('complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Set the new master password after recovery; ends all sessions' })
  @ApiErrors('RECOVERY_EXPIRED', 'KDF_PARAMS', 'BUSY')
  @ApiResponse({ status: 200, type: RecoveryCompletedDto })
  async complete(@Body() dto: RecoveryCompleteDto, @Ctx() ctx: RequestContext) {
    await this.recovery.completePasskey(dto, ctx);
    return RECOVERY_COMPLETED;
  }

  // ---------- US-23 / SR-11: lost device, password still known ----------

  @Post('device/start')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'US-23: lost my device but know my password. Emails a 15-minute link' })
  @ApiResponse({ status: 202, type: MessageDto })
  async deviceStart(@Body() dto: EmailDto, @Ctx() ctx: RequestContext) {
    await this.recovery.startDevice(dto.email, ctx);
    return DEVICE_RECOVERY_STARTED;
  }

  @Post('device/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-23: emailed link + master password proof. Returns an enrolment session to register the new device' })
  @ApiResponse({ status: 200, type: NextStepDto })
  @ApiErrors('LINK_INVALID', 'LINK_EXPIRED', 'INVALID_CREDENTIALS', 'ACCOUNT_LOCKED', 'TOO_MANY_ATTEMPTS', 'BUSY')
  async deviceVerify(@Body() dto: DeviceRecoveryVerifyDto, @Ctx() ctx: RequestContext, @Res({ passthrough: true }) res: Response) {
    const { user, issued } = await this.recovery.verifyDevice(dto.token, dto.authProof, ctx);
    this.cookie.set(res, issued);
    return deviceRecoveryVerifiedView(issued.csrfToken, user);
  }
}
