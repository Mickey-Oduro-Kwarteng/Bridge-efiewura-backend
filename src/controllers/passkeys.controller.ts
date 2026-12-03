import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiErrors } from '../common/api-docs';
import { Auth, RequireSession, RequireStepUp } from '../common/auth.guard';
import { Ctx, RequestContext } from '../common/request-context';
import { SessionCookie } from '../common/session-cookie';
import { PasskeyRegisterOptionsDto, PasskeyRegisterVerifyDto, PasskeyRenameDto } from '../dtos';
import { PasskeysService } from '../services/passkeys.service';
import { ResolvedSession } from '../services/sessions.service';
import {
  PasskeyDto,
  PasskeyRegisteredDto,
  passkeyRegisteredView,
  passkeyView,
  RemovedDeviceDto,
  removedDeviceView,
  WebAuthnOptionsDto,
} from '../views';

@ApiTags('Passkeys')
@Controller('passkeys')
export class PasskeysController {
  constructor(
    private readonly passkeys: PasskeysService,
    private readonly cookie: SessionCookie,
  ) {}

  @Get()
  @RequireSession('full')
  @ApiOperation({ summary: 'US-18: my devices' })
  @ApiResponse({ status: 200, type: [PasskeyDto] })
  async list(@Auth() auth: ResolvedSession) {
    return (await this.passkeys.list(auth.user.id)).map(passkeyView);
  }

  @Post('register/options')
  @HttpCode(HttpStatus.OK)
  @RequireSession('enrol', 'full')
  @ApiOperation({ summary: 'Start Face ID registration (full sessions need a Face ID check in the last 5 minutes)' })
  @ApiErrors('STEP_UP_REQUIRED')
  @ApiResponse({ status: 200, type: WebAuthnOptionsDto })
  options(@Body() _dto: PasskeyRegisterOptionsDto, @Auth() auth: ResolvedSession) {
    return this.passkeys.registrationOptions(auth);
  }

  @Post('register/verify')
  @HttpCode(HttpStatus.CREATED)
  @RequireSession('enrol', 'full')
  @ApiOperation({ summary: 'Save the passkey and its vault key backup; finishes sign-up or adds a device' })
  @ApiResponse({ status: 201, type: PasskeyRegisteredDto })
  @ApiErrors('PASSKEY_FAILED', 'PASSKEY_EXISTS', 'STEP_UP_REQUIRED')
  async verify(@Body() dto: PasskeyRegisterVerifyDto, @Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext, @Res({ passthrough: true }) res: Response) {
    const { passkey, issued } = await this.passkeys.register(auth, dto, ctx);
    if (issued) this.cookie.set(res, issued);
    return passkeyRegisteredView(issued?.csrfToken ?? auth.session.csrfToken, passkey);
  }

  @Patch(':id')
  @RequireSession('full')
  @ApiOperation({ summary: 'US-18: rename a device' })
  @ApiResponse({ status: 200, type: PasskeyDto })
  @ApiErrors('NOT_FOUND')
  async rename(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PasskeyRenameDto, @Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext) {
    return passkeyView(await this.passkeys.rename(auth.user.id, id, dto.deviceName, ctx));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequireSession('full')
  @RequireStepUp()
  @ApiOperation({ summary: 'US-19: remove a device. Needs Face ID in the last 5 minutes; the last device cannot be removed' })
  @ApiErrors('LAST_DEVICE', 'NOT_FOUND')
  @ApiResponse({ status: 200, type: RemovedDeviceDto })
  async remove(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext) {
    return removedDeviceView(await this.passkeys.remove(auth, id, ctx));
  }
}
