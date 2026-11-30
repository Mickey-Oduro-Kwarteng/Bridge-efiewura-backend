import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request, Response } from 'express';
import { DataSource, Repository } from 'typeorm';
import { AlertsService } from '../common/alerts.service';
import { AuditService } from '../common/audit.service';
import { Auth, RequireSession, RequireStepUp, STEP_UP_MINUTES } from '../common/auth.guard';
import { PasskeyRegisterOptionsDto, PasskeyRegisterVerifyDto, PasskeyRenameDto } from '../common/dto';
import { AppError } from '../common/errors';
import { ResolvedSession, SessionsService } from '../common/sessions.service';
import { clientIp } from '../common/util';
import { WebAuthnService } from '../common/webauthn.service';
import { Passkey, User } from '../entities';
import { ApiErrors, PasskeyDto, PasskeyRegisteredDto, RemovedDeviceDto, WebAuthnOptionsDto } from '../common/api-docs';

const stepUpRequired = () => new AppError(HttpStatus.FORBIDDEN, 'STEP_UP_REQUIRED', 'Confirm with Face ID to continue.');

/**
 * Face ID devices (US-04, US-18, US-19).
 * Registration is allowed for the enrolment session (sign-up, lost-device recovery) or a
 * full session with a fresh Face ID check. Never for a password-only session: that would
 * let someone with just the password add their own second factor.
 */
@ApiTags('Passkeys')
@Controller('passkeys')
export class PasskeysController {
  constructor(
    @InjectRepository(Passkey) private readonly passkeys: Repository<Passkey>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly webauthn: WebAuthnService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    private readonly alerts: AlertsService,
  ) {}

  @Get()
  @RequireSession('full')
  @ApiOperation({ summary: 'US-18: my devices' })
  @ApiResponse({ status: 200, type: [PasskeyDto] })
  async list(@Auth() auth: ResolvedSession) {
    const rows = await this.passkeys.find({ where: { userId: auth.user.id }, order: { createdAt: 'ASC' } });
    return rows.map(toDto);
  }

  @Post('register/options')
  @HttpCode(HttpStatus.OK)
  @RequireSession('enrol', 'full')
  @ApiOperation({ summary: 'Start Face ID registration (full sessions need a Face ID check in the last 5 minutes)' })
  @ApiErrors('STEP_UP_REQUIRED')
  @ApiResponse({ status: 200, type: WebAuthnOptionsDto })
  async options(@Body() _dto: PasskeyRegisterOptionsDto, @Auth() auth: ResolvedSession) {
    this.assertFreshIfFull(auth);
    const existing = await this.passkeys.find({ where: { userId: auth.user.id } });
    return this.webauthn.registrationOptions(auth.user, existing, auth.session.id);
  }

  @Post('register/verify')
  @HttpCode(HttpStatus.CREATED)
  @RequireSession('enrol', 'full')
  @ApiOperation({ summary: 'Save the passkey and its vault key backup; finishes sign-up or adds a device' })
  @ApiResponse({ status: 201, type: PasskeyRegisteredDto })
  @ApiErrors('PASSKEY_FAILED', 'PASSKEY_EXISTS', 'STEP_UP_REQUIRED')
  async verify(@Body() dto: PasskeyRegisterVerifyDto, @Auth() auth: ResolvedSession, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertFreshIfFull(auth);
    const cred = await this.webauthn.verifyRegistration(dto.response as never, auth.user.id, auth.session.id);
    if (await this.passkeys.exists({ where: { credentialId: cred.credentialId } })) {
      throw new AppError(HttpStatus.CONFLICT, 'PASSKEY_EXISTS', 'This passkey is already registered.');
    }
    const hadDevices = await this.passkeys.count({ where: { userId: auth.user.id } });
    const passkey = await this.passkeys.save(
      this.passkeys.create({
        userId: auth.user.id,
        credentialId: cred.credentialId,
        publicKey: cred.publicKey,
        signCount: String(cred.signCount),
        transports: cred.transports,
        deviceName: dto.deviceName.trim(),
        wrappedKeyPasskey: dto.wrappedKeyPasskey,
        lastUsedAt: new Date(),
      }),
    );
    const ip = clientIp(req);
    await this.audit.log('passkey.registered', { userId: auth.user.id, ip, detail: { device: passkey.deviceName } });
    // SR-13: every new device after the first one triggers an alert.
    if (hadDevices > 0) await this.alerts.send(auth.user, 'new_device', { ip, device: passkey.deviceName });

    let csrfToken = auth.session.csrfToken;
    if (auth.session.stage === 'enrol') {
      // Sign-up (or lost-device recovery) is done: this session becomes a full one.
      await this.users.update({ id: auth.user.id }, { enrolled: true, lastLoginAt: new Date() });
      ({ csrfToken } = await this.sessions.replace(auth.session, 'full', req, res, { stepUp: true }));
    }
    return { csrfToken, passkey: toDto(passkey) };
  }

  @Patch(':id')
  @RequireSession('full')
  @ApiOperation({ summary: 'US-18: rename a device' })
  @ApiResponse({ status: 200, type: PasskeyDto })
  @ApiErrors('NOT_FOUND')
  async rename(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PasskeyRenameDto, @Auth() auth: ResolvedSession, @Req() req: Request) {
    const passkey = await this.mine(id, auth.user.id);
    passkey.deviceName = dto.deviceName.trim();
    await this.passkeys.save(passkey);
    await this.audit.log('passkey.renamed', { userId: auth.user.id, ip: clientIp(req), detail: { device: passkey.deviceName } });
    return toDto(passkey);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequireSession('full')
  @RequireStepUp()
  @ApiOperation({ summary: 'US-19: remove a device. Needs Face ID in the last 5 minutes; the last device cannot be removed' })
  @ApiErrors('LAST_DEVICE', 'NOT_FOUND')
  @ApiResponse({ status: 200, type: RemovedDeviceDto })
  async remove(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession, @Req() req: Request) {
    const removed = await this.dataSource.transaction(async (tx) => {
      // Lock the user's passkeys so two removals can't both pass the "keep one" check.
      const all = await tx.find(Passkey, { where: { userId: auth.user.id }, lock: { mode: 'pessimistic_write' } });
      const target = all.find((p) => p.id === id);
      if (!target) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Device not found.');
      if (all.length <= 1) {
        throw new AppError(HttpStatus.CONFLICT, 'LAST_DEVICE', 'You must keep at least one device. Add another before removing this one.');
      }
      await tx.delete(Passkey, { id });
      return target;
    });
    const ip = clientIp(req);
    await this.audit.log('passkey.removed', { userId: auth.user.id, ip, detail: { device: removed.deviceName } });
    await this.alerts.send(auth.user, 'device_removed', { ip, device: removed.deviceName });
    return { removed: toDto(removed) };
  }

  private assertFreshIfFull(auth: ResolvedSession) {
    if (auth.session.stage !== 'full') return;
    const at = auth.session.stepUpAt?.getTime() ?? 0;
    if (Date.now() - at > STEP_UP_MINUTES * 60_000) throw stepUpRequired();
  }

  private async mine(id: string, userId: string) {
    const p = await this.passkeys.findOne({ where: { id, userId } });
    if (!p) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Device not found.');
    return p;
  }
}

function toDto(p: Passkey) {
  return { id: p.id, deviceName: p.deviceName, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt };
}
