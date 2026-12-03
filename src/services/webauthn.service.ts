import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { LessThan, Repository } from 'typeorm';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { Challenge, ChallengePurpose, Passkey, User } from '../models';
import { AppError } from '../common/errors';
import { minutesFromNow } from '../common/util';

const CHALLENGE_MINUTES = 5;

/**
 * All WebAuthn checks go through SimpleWebAuthn (a maintained library), never by hand.
 * Every challenge is stored, bound to a purpose (and user or session), and used once.
 */
@Injectable()
export class WebAuthnService {
  constructor(
    @InjectRepository(Challenge) private readonly challenges: Repository<Challenge>,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async registrationOptions(user: User, existing: Passkey[], sessionId: string) {
    const options = await generateRegistrationOptions({
      rpName: this.config.rpName,
      rpID: this.config.rpId,
      userName: user.email,
      userDisplayName: user.name,
      userID: Buffer.from(user.id),
      attestationType: 'none',
      excludeCredentials: existing.map((p) => ({ id: p.credentialId, transports: p.transports as AuthenticatorTransportFuture[] })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      // The browser adds prf.eval to derive the key that wraps the vault key backup (SR-10).
      extensions: { prf: {} } as never,
    });
    await this.store(options.challenge, 'register', { userId: user.id, sessionId });
    return options;
  }

  async verifyRegistration(response: RegistrationResponseJSON, userId: string, sessionId: string) {
    const challenge = await this.consume(response.response?.clientDataJSON, 'register');
    if (!challenge || challenge.userId !== userId || challenge.sessionId !== sessionId) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'PASSKEY_FAILED', 'Face ID check failed. Try again.');
    }
    let result;
    try {
      result = await verifyRegistrationResponse({
        response,
        expectedChallenge: challenge.challenge,
        expectedOrigin: this.config.origins,
        expectedRPID: this.config.rpId,
        requireUserVerification: true,
      });
    } catch {
      throw new AppError(HttpStatus.BAD_REQUEST, 'PASSKEY_FAILED', 'Face ID check failed. Try again.');
    }
    if (!result.verified || !result.registrationInfo) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'PASSKEY_FAILED', 'Face ID check failed. Try again.');
    }
    const { credential } = result.registrationInfo;
    return {
      credentialId: credential.id,
      publicKey: Buffer.from(credential.publicKey),
      signCount: credential.counter,
      transports: (response.response.transports ?? credential.transports ?? []) as string[],
    };
  }

  /** Options for sign-in (allowCredentials = the user's passkeys) or recovery (discoverable, none listed). */
  async authenticationOptions(purpose: ChallengePurpose, opts: { passkeys?: Passkey[]; userId?: string; sessionId?: string }) {
    const options = await generateAuthenticationOptions({
      rpID: this.config.rpId,
      userVerification: 'required',
      allowCredentials: opts.passkeys?.map((p) => ({
        id: p.credentialId,
        // 'hybrid' lets the browser offer the QR code to use a phone (US-07)
        transports: Array.from(new Set([...(p.transports as AuthenticatorTransportFuture[]), 'hybrid' as const])),
      })),
    });
    await this.store(options.challenge, purpose, { userId: opts.userId, sessionId: opts.sessionId });
    return options;
  }

  /** Returns the challenge row for this response, or null. The challenge is deleted either way. */
  async consumeFor(response: AuthenticationResponseJSON, purpose: ChallengePurpose) {
    return this.consume(response.response?.clientDataJSON, purpose);
  }

  /** True when the assertion is valid for this passkey and challenge. Never throws. */
  async verifyAuthentication(response: AuthenticationResponseJSON, passkey: Passkey, challenge: string) {
    try {
      const result = await verifyAuthenticationResponse({
        response,
        expectedChallenge: challenge,
        expectedOrigin: this.config.origins,
        expectedRPID: this.config.rpId,
        requireUserVerification: true,
        credential: {
          id: passkey.credentialId,
          publicKey: new Uint8Array(passkey.publicKey),
          counter: Number(passkey.signCount),
          transports: passkey.transports as AuthenticatorTransportFuture[],
        },
      });
      return result.verified ? { ok: true as const, newCounter: result.authenticationInfo.newCounter } : { ok: false as const };
    } catch {
      // includes a sign count going backwards, a sign of a cloned passkey
      return { ok: false as const };
    }
  }

  async purgeExpired() {
    await this.challenges.delete({ expiresAt: LessThan(new Date()) });
  }

  private async store(challenge: string, purpose: ChallengePurpose, opts: { userId?: string; sessionId?: string }) {
    await this.challenges.insert({
      challenge,
      purpose,
      userId: opts.userId ?? null,
      sessionId: opts.sessionId ?? null,
      expiresAt: minutesFromNow(CHALLENGE_MINUTES),
    });
  }

  private async consume(clientDataJSON: string | undefined, purpose: ChallengePurpose): Promise<Challenge | null> {
    if (typeof clientDataJSON !== 'string') return null;
    let challenge: string;
    try {
      challenge = JSON.parse(Buffer.from(clientDataJSON, 'base64url').toString('utf8')).challenge;
    } catch {
      return null;
    }
    if (typeof challenge !== 'string') return null;
    const row = await this.challenges.findOne({ where: { challenge, purpose } });
    if (!row) return null;
    const deleted = await this.challenges.delete({ id: row.id });
    if (!deleted.affected || row.expiresAt.getTime() < Date.now()) return null;
    return row;
  }
}
