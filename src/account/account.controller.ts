import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { ApiResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { In, Repository } from 'typeorm';
import { AlertsService } from '../common/alerts.service';
import { AuditService } from '../common/audit.service';
import { Auth, RequireSession, RequireStepUp } from '../common/auth.guard';
import { ChangePasswordDto, PageQuery, WebAuthnResponseDto } from '../common/dto';
import { AppError, accountLocked, invalidCredentials } from '../common/errors';
import { LockoutService } from '../common/lockout.service';
import { PasswordService } from '../common/password.service';
import { ResolvedSession, SessionsService } from '../common/sessions.service';
import { clientIp } from '../common/util';
import { WebAuthnService } from '../common/webauthn.service';
import { AuditLog, Passkey, User } from '../entities';
import { AccountDto, ActivityListDto, ApiErrors, PasswordChangedDto, SessionEndedDto, SessionRowDto, StepUpDto, WebAuthnOptionsDto } from '../common/api-docs';

/** What staff see in "My activity" (US-16), with plain-language labels. */
const ACTIVITY_LABELS: Record<string, string> = {
  'signin.completed': 'Signed in',
  'signin.password_failed': 'Wrong master password',
  'signin.passkey_failed': 'Face ID check failed',
  'account.locked': 'Sign-in locked after failed attempts',
  'recovery.locked': 'Recovery locked after failed attempts',
  'passkey.registered': 'Device added',
  'passkey.renamed': 'Device renamed',
  'passkey.removed': 'Device removed',
  'password.changed': 'Master password changed',
  'signout.everywhere': 'Signed out everywhere',
  'session.ended': 'Session ended',
  'recovery.completed': 'Account recovered',
  'recovery.device_verified': 'Lost-device recovery used',
  'recovery.full_requested': 'Full recovery requested',
  'recovery.full_approved': 'Full recovery approved by an admin',
  'recovery.full_rejected': 'Full recovery rejected by an admin',
  'security.not_me': "Reported 'This wasn't me'",
  'admin.user_disabled': 'Account disabled by an admin',
  'admin.user_enabled': 'Account enabled by an admin',
  'admin.user_unlocked': 'Unlocked by an admin',
  'admin.sessions_revoked': 'Signed out everywhere by an admin',
  'admin.role_changed': 'Role changed by an admin',
};

@ApiTags('Account')
@Controller('account')
@RequireSession('full')
export class AccountController {
  constructor(
    @InjectRepository(Passkey) private readonly passkeys: Repository<Passkey>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(AuditLog) private readonly auditLog: Repository<AuditLog>,
    private readonly webauthn: WebAuthnService,
    private readonly sessions: SessionsService,
    private readonly passwords: PasswordService,
    private readonly lockout: LockoutService,
    private readonly audit: AuditService,
    private readonly alerts: AlertsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  @ApiOperation({ summary: 'My profile and registered devices' })
  @ApiResponse({ status: 200, type: AccountDto })
  async me(@Auth() { user }: ResolvedSession) {
    const devices = await this.passkeys.find({ where: { userId: user.id }, order: { createdAt: 'ASC' } });
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
      devices: devices.map((d) => ({ id: d.id, deviceName: d.deviceName, createdAt: d.createdAt, lastUsedAt: d.lastUsedAt })),
      // GH-16: true when a company recovery key exists but this vault has no copy for it yet
      // (accounts made before the key was set up). The browser adds it on the next password change.
      needsCompanyCopy: !!this.config.recoveryPublicKeyPem && !user.wrappedKeyCompany,
    };
  }

  // ---------- SR-09: Face ID step-up ----------

  @Post('step-up/options')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'SR-09: start a fresh Face ID check before a sensitive action' })
  @ApiResponse({ status: 200, type: WebAuthnOptionsDto })
  async stepUpOptions(@Auth() auth: ResolvedSession) {
    const passkeys = await this.passkeys.find({ where: { userId: auth.user.id } });
    return this.webauthn.authenticationOptions('step_up', { passkeys, userId: auth.user.id, sessionId: auth.session.id });
  }

  @Post('step-up/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'SR-09: finish the Face ID check; sensitive actions are allowed for 5 minutes' })
  @ApiErrors('PASSKEY_FAILED', 'ACCOUNT_LOCKED', 'TOO_MANY_ATTEMPTS')
  @ApiResponse({ status: 200, type: StepUpDto })
  async stepUpVerify(@Body() dto: WebAuthnResponseDto, @Auth() auth: ResolvedSession, @Req() req: Request) {
    const ip = clientIp(req);
    const ticket = await this.lockout.reserve('signin', auth.user.id, auth.user.email);
    const challenge = await this.webauthn.consumeFor(dto.response as never, 'step_up');
    const credentialId = (dto.response as { id?: unknown }).id;
    const passkey = typeof credentialId === 'string' ? await this.passkeys.findOne({ where: { credentialId, userId: auth.user.id } }) : null;
    const valid =
      challenge && passkey && challenge.sessionId === auth.session.id
        ? await this.webauthn.verifyAuthentication(dto.response as never, passkey, challenge.challenge)
        : { ok: false as const };
    if (!valid.ok || !passkey) {
      await this.audit.log('stepup.failed', { userId: auth.user.id, ip });
      const lockedUntil = await this.lockout.failed(ticket, auth.user.id, auth.user.email, ip);
      if (lockedUntil) {
        await this.sessions.end(auth.session.id);
        throw accountLocked(lockedUntil);
      }
      throw new AppError(HttpStatus.UNAUTHORIZED, 'PASSKEY_FAILED', 'Face ID check failed. Try again.');
    }
    await this.passkeys.update({ id: passkey.id }, { signCount: String(valid.newCounter), lastUsedAt: new Date() });
    await this.lockout.reset('signin', auth.user.id);
    await this.sessions.markStepUp(auth.session.id);
    await this.audit.log('stepup.completed', { userId: auth.user.id, ip, detail: { device: passkey.deviceName } });
    return { ok: true, validForMinutes: 5 };
  }

  // ---------- US-20 / US-21: password and sessions ----------

  @Post('password')
  @HttpCode(HttpStatus.OK)
  @RequireStepUp()
  @ApiOperation({ summary: 'US-20: change the master password. Needs the current password proof and Face ID in the last 5 minutes; other sessions end' })
  @ApiErrors('INVALID_CREDENTIALS', 'ACCOUNT_LOCKED', 'TOO_MANY_ATTEMPTS', 'BUSY', 'KDF_PARAMS', 'STEP_UP_REQUIRED', 'COMPANY_COPY_REQUIRED')
  @ApiResponse({ status: 200, type: PasswordChangedDto })
  async changePassword(@Body() dto: ChangePasswordDto, @Auth() auth: ResolvedSession, @Req() req: Request) {
    const ip = clientIp(req);
    const kdfParams = this.passwords.assertKdfParams(dto.kdfParams);
    if (this.config.recoveryPublicKeyPem && !auth.user.wrappedKeyCompany && !dto.wrappedKeyCompany) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'COMPANY_COPY_REQUIRED', 'Encrypt the vault key to the company recovery key from /config and send it as wrappedKeyCompany.');
    }
    this.passwords.assertCapacity();
    const ticket = await this.lockout.reserve('signin', auth.user.id, auth.user.email);
    const ok = await this.passwords.verifyProof(auth.user.authHash, dto.currentAuthProof);
    if (!ok) {
      const lockedUntil = await this.lockout.failed(ticket, auth.user.id, auth.user.email, ip);
      await this.audit.log('signin.password_failed', { userId: auth.user.id, ip, detail: { during: 'password_change' } });
      if (lockedUntil) {
        await this.sessions.end(auth.session.id);
        throw accountLocked(lockedUntil);
      }
      throw invalidCredentials();
    }
    await this.lockout.release(ticket, auth.user.id);
    const authHash = await this.passwords.hashProof(dto.authProof);
    // The vault key itself doesn't change, so items, passkey backups and the company copy stay valid.
    await this.users.update(
      { id: auth.user.id },
      {
        authHash,
        kdfParams,
        salt: dto.salt,
        wrappedKeyPw: dto.wrappedKeyPw,
        // Only fill a missing company copy; never let a session replace an existing one.
        ...(dto.wrappedKeyCompany && !auth.user.wrappedKeyCompany ? { wrappedKeyCompany: dto.wrappedKeyCompany } : {}),
      },
    );
    const ended = await this.sessions.endAllExcept(auth.user.id, auth.session.id);
    await this.audit.log('password.changed', { userId: auth.user.id, ip, detail: { otherSessionsEnded: ended } });
    await this.alerts.send(auth.user, 'password_changed', { ip });
    return { ok: true, otherSessionsEnded: ended };
  }

  @Get('sessions')
  @ApiOperation({ summary: 'US-21: where I am signed in' })
  @ApiResponse({ status: 200, type: [SessionRowDto] })
  async sessionsList(@Auth() auth: ResolvedSession) {
    const rows = await this.sessions.listForUser(auth.user.id);
    return rows.map((s) => ({
      id: s.id,
      current: s.id === auth.session.id,
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
      ip: s.ip,
      userAgent: s.userAgent,
    }));
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-21: end one session' })
  @ApiErrors('NOT_FOUND')
  @ApiResponse({ status: 200, type: SessionEndedDto })
  async endSession(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession, @Req() req: Request) {
    if (!(await this.sessions.endOne(auth.user.id, id))) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Session not found.');
    await this.audit.log('session.ended', { userId: auth.user.id, ip: clientIp(req), detail: { current: id === auth.session.id } });
    return { ended: true, current: id === auth.session.id };
  }

  // ---------- US-16: my activity ----------

  @Get('activity')
  @ApiOperation({ summary: 'US-16: my sign-ins, failures, device and password changes, newest first' })
  @ApiResponse({ status: 200, type: ActivityListDto })
  async activity(@Query() q: PageQuery, @Auth() auth: ResolvedSession) {
    const page = q.page ?? 1;
    const pageSize = Math.min(q.pageSize ?? 50, 100);
    const [rows, total] = await this.auditLog.findAndCount({
      where: { userId: auth.user.id, event: In(Object.keys(ACTIVITY_LABELS)) },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return {
      page,
      pageSize,
      total,
      items: rows.map((r) => ({
        event: r.event,
        label: ACTIVITY_LABELS[r.event],
        at: r.createdAt,
        ip: r.ip,
        device: typeof r.detail?.device === 'string' ? r.detail.device : null,
        byAdmin: r.actorId !== null && r.actorId !== r.userId,
      })),
    };
  }
}
