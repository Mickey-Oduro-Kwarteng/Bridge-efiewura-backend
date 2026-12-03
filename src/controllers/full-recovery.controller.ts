import { Body, Controller, HttpCode, HttpStatus, Inject, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiErrors } from '../common/api-docs';
import { Ctx, RequestContext } from '../common/request-context';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { EmailDto, FullRecoveryVerifyDto, RecoveryCompleteDto, RecoveryTokenDto } from '../dtos';
import { FullRecoveryService } from '../services/full-recovery.service';
import {
  FULL_RECOVERY_STARTED,
  FullRecoveryRequestDto,
  fullRecoveryRequestView,
  FullRecoveryStatusDto,
  fullRecoveryStatusView,
  MessageDto,
  RECOVERY_COMPLETED,
  RecoveryCompletedDto,
} from '../views';

@ApiTags('Recovery')
@Controller('recovery/full')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class FullRecoveryController {
  constructor(
    private readonly fullRecovery: FullRecoveryService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('start')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'US-24: lost password and every device. Emails a 15-minute link' })
  @ApiResponse({ status: 202, type: MessageDto })
  @ApiErrors('RECOVERY_SERVICE_UNAVAILABLE')
  async start(@Body() dto: EmailDto, @Ctx() ctx: RequestContext) {
    await this.fullRecovery.start(dto.email, ctx);
    return FULL_RECOVERY_STARTED;
  }

  @Post('verify')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "US-24: link + the browser's one-off public key. Creates a request for an admin to approve" })
  @ApiResponse({ status: 201, type: FullRecoveryRequestDto })
  @ApiErrors('BAD_PUBLIC_KEY', 'LINK_INVALID', 'LINK_EXPIRED')
  async verify(@Body() dto: FullRecoveryVerifyDto, @Ctx() ctx: RequestContext) {
    const { requestId, recoveryToken, expiresAt } = await this.fullRecovery.verify(dto.token, dto.recipientPublicKey, ctx);
    return fullRecoveryRequestView(requestId, recoveryToken, expiresAt);
  }

  @Post('status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-24: check the request. Once approved, returns the vault key encrypted to the one-off key' })
  @ApiResponse({ status: 200, type: FullRecoveryStatusDto })
  @ApiErrors('RECOVERY_EXPIRED')
  async status(@Body() dto: RecoveryTokenDto) {
    return fullRecoveryStatusView(await this.fullRecovery.status(dto.recoveryToken), this.config.kdfDefaults);
  }

  @Post('complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-24: set the new master password. Every session ends; sign in again with the new password and an emailed code' })
  @ApiResponse({ status: 200, type: RecoveryCompletedDto })
  @ApiErrors('NOT_APPROVED', 'KDF_PARAMS', 'BUSY')
  async complete(@Body() dto: RecoveryCompleteDto, @Ctx() ctx: RequestContext) {
    await this.fullRecovery.complete(dto, ctx);
    return RECOVERY_COMPLETED;
  }
}
