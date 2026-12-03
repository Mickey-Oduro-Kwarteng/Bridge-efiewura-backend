import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { STEP_UP_MINUTES } from '../common/auth.guard';
import { AppError } from '../common/errors';
import { RequestContext } from '../common/request-context';
import { PasskeyRegisterVerifyDto } from '../dtos';
import { Passkey, User } from '../models';
import { AlertsService } from './alerts.service';
import { AuditService } from './audit.service';
import { IssuedSession, ResolvedSession, SessionsService } from './sessions.service';
import { WebAuthnService } from './webauthn.service';

/**
 * Face ID devices (US-04, US-18, US-19).
 * Registration is allowed for the enrolment session (sign-up, lost-device recovery) or a
 * full session with a fresh Face ID check. Never for a password-only session: that would
 * let someone with just the password add their own second factor.
 */
@Injectable()
export class PasskeysService {
  constructor(
    @InjectRepository(Passkey) private readonly passkeys: Repository<Passkey>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly webauthn: WebAuthnService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    private readonly alerts: AlertsService,
  ) {}

  list(userId: string): Promise<Passkey[]> {
    return this.passkeys.find({ where: { userId }, order: { createdAt: 'ASC' } });
  }

  async registrationOptions(auth: ResolvedSession) {
    this.assertFreshIfFull(auth);
    const existing = await this.passkeys.find({ where: { userId: auth.user.id } });
    return this.webauthn.registrationOptions(auth.user, existing, auth.session.id);
  }

  /**
   * Saves the passkey and its vault key backup. For an enrolment session this finishes sign-up
   * (or lost-device recovery) and returns the new full session; otherwise `issued` is null.
   */
  async register(auth: ResolvedSession, dto: PasskeyRegisterVerifyDto, ctx: RequestContext): Promise<{ passkey: Passkey; issued: IssuedSession | null }> {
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
    await this.audit.log('passkey.registered', { userId: auth.user.id, ip: ctx.ip, detail: { device: passkey.deviceName } });
    // SR-13: every new device after the first one triggers an alert.
    if (hadDevices > 0) await this.alerts.send(auth.user, 'new_device', { ip: ctx.ip, device: passkey.deviceName });

    if (auth.session.stage !== 'enrol') return { passkey, issued: null };
    // Sign-up (or lost-device recovery) is done: this session becomes a full one.
    await this.users.update({ id: auth.user.id }, { enrolled: true, lastLoginAt: new Date() });
    const issued = await this.sessions.replace(auth.session, 'full', ctx, { stepUp: true });
    return { passkey, issued };
  }

  async rename(userId: string, id: string, deviceName: string, ctx: RequestContext): Promise<Passkey> {
    const passkey = await this.mine(id, userId);
    passkey.deviceName = deviceName.trim();
    await this.passkeys.save(passkey);
    await this.audit.log('passkey.renamed', { userId, ip: ctx.ip, detail: { device: passkey.deviceName } });
    return passkey;
  }

  /** US-19: the last device can never be removed. */
  async remove(auth: ResolvedSession, id: string, ctx: RequestContext): Promise<Passkey> {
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
    await this.audit.log('passkey.removed', { userId: auth.user.id, ip: ctx.ip, detail: { device: removed.deviceName } });
    await this.alerts.send(auth.user, 'device_removed', { ip: ctx.ip, device: removed.deviceName });
    return removed;
  }

  private assertFreshIfFull(auth: ResolvedSession) {
    if (auth.session.stage !== 'full') return;
    const at = auth.session.stepUpAt?.getTime() ?? 0;
    if (Date.now() - at > STEP_UP_MINUTES * 60_000) {
      throw new AppError(HttpStatus.FORBIDDEN, 'STEP_UP_REQUIRED', 'Confirm with Face ID to continue.');
    }
  }

  private async mine(id: string, userId: string): Promise<Passkey> {
    const p = await this.passkeys.findOne({ where: { id, userId } });
    if (!p) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Device not found.');
    return p;
  }
}
