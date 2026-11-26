import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request, Response } from 'express';
import { Repository } from 'typeorm';
import { AuditService } from '../common/audit.service';
import { Auth, RequireSession } from '../common/auth.guard';
import { PasskeyRegisterOptionsDto, PasskeyRegisterVerifyDto } from '../common/dto';
import { AppError } from '../common/errors';
import { ResolvedSession, SessionsService } from '../common/sessions.service';
import { clientIp } from '../common/util';
import { WebAuthnService } from '../common/webauthn.service';
import { Passkey, User } from '../entities';

/**
 * Face ID registration (US-04). Allowed for the enrolment session right after sign-up,
 * or a full session (adding a device, US-18 follow-up). NOT allowed for a password-only
 * session: that would let someone with just the password add their own second factor.
 */
@ApiTags('Passkeys')
@Controller('passkeys')
export class PasskeysController {
  constructor(
    @InjectRepository(Passkey) private readonly passkeys: Repository<Passkey>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly webauthn: WebAuthnService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
  ) {}

  @Post('register/options')
  @HttpCode(HttpStatus.OK)
  @RequireSession('enrol', 'full')
  @ApiOperation({ summary: 'Start Face ID registration' })
  async options(@Body() _dto: PasskeyRegisterOptionsDto, @Auth() auth: ResolvedSession) {
    const existing = await this.passkeys.find({ where: { userId: auth.user.id } });
    return this.webauthn.registrationOptions(auth.user, existing, auth.session.id);
  }

  @Post('register/verify')
  @HttpCode(HttpStatus.CREATED)
  @RequireSession('enrol', 'full')
  @ApiOperation({ summary: 'Save the passkey and its vault key backup; finishes sign-up' })
  async verify(
    @Body() dto: PasskeyRegisterVerifyDto,
    @Auth() auth: ResolvedSession,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cred = await this.webauthn.verifyRegistration(dto.response as never, auth.user.id, auth.session.id);
    if (await this.passkeys.exists({ where: { credentialId: cred.credentialId } })) {
      throw new AppError(HttpStatus.CONFLICT, 'PASSKEY_EXISTS', 'This passkey is already registered.');
    }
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
    await this.audit.log('passkey.registered', { userId: auth.user.id, ip: clientIp(req), detail: { device: passkey.deviceName } });

    let csrfToken = auth.session.csrfToken;
    if (auth.session.stage === 'enrol') {
      // Sign-up is done: the account is usable from now on and this session becomes a full one.
      await this.users.update({ id: auth.user.id }, { enrolled: true, lastLoginAt: new Date() });
      ({ csrfToken } = await this.sessions.replace(auth.session, 'full', req, res));
    }
    return { csrfToken, passkey: { id: passkey.id, deviceName: passkey.deviceName, createdAt: passkey.createdAt } };
  }
}
