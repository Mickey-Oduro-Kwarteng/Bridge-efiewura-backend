import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppError, accountLocked } from '../common/errors';
import { RequestContext } from '../common/request-context';
import { Passkey } from '../models';
import { AuditEvent, AuditService } from './audit.service';
import { LockoutService } from './lockout.service';
import { ResolvedSession, SessionsService } from './sessions.service';
import { WebAuthnService } from './webauthn.service';

/**
 * A Face ID check for someone already part-way signed in: sign-in step 2 and the step-up before
 * sensitive actions (SR-09). Failures count toward the sign-in lockout (SR-06); when it locks,
 * the session ends too.
 */
@Injectable()
export class FaceIdService {
  constructor(
    @InjectRepository(Passkey) private readonly passkeys: Repository<Passkey>,
    private readonly webauthn: WebAuthnService,
    private readonly lockout: LockoutService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
  ) {}

  /** Challenge for one of this person's own passkeys, tied to this session. */
  async options(purpose: 'signin' | 'step_up', auth: ResolvedSession) {
    const passkeys = await this.passkeys.find({ where: { userId: auth.user.id } });
    return this.webauthn.authenticationOptions(purpose, { passkeys, userId: auth.user.id, sessionId: auth.session.id });
  }

  /** Returns the passkey that passed. Throws PASSKEY_FAILED, or ACCOUNT_LOCKED after ending the session. */
  async check(purpose: 'signin' | 'step_up', auth: ResolvedSession, response: Record<string, unknown>, ctx: RequestContext, failedEvent: AuditEvent): Promise<Passkey> {
    const { user, session } = auth;
    const ticket = await this.lockout.reserve('signin', user.id, user.email);
    const challenge = await this.webauthn.consumeFor(response as never, purpose);
    const credentialId = (response as { id?: unknown }).id;
    const passkey = typeof credentialId === 'string' ? await this.passkeys.findOne({ where: { credentialId, userId: user.id } }) : null;
    const valid =
      challenge && passkey && challenge.sessionId === session.id
        ? await this.webauthn.verifyAuthentication(response as never, passkey, challenge.challenge)
        : { ok: false as const };

    if (!valid.ok || !passkey) {
      await this.audit.log(failedEvent, { userId: user.id, ip: ctx.ip });
      const lockedUntil = await this.lockout.failed(ticket, user.id, user.email, ctx.ip);
      if (lockedUntil) {
        await this.sessions.end(session.id);
        throw accountLocked(lockedUntil);
      }
      throw new AppError(HttpStatus.UNAUTHORIZED, 'PASSKEY_FAILED', 'Face ID check failed. Try again.');
    }
    await this.passkeys.update({ id: passkey.id }, { signCount: String(valid.newCounter), lastUsedAt: new Date() });
    await this.lockout.reset('signin', user.id);
    return passkey;
  }
}
