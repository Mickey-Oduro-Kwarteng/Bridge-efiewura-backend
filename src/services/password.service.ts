import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { KdfParams } from '../models';
import { AppError } from '../common/errors';
import { Limiter, LimiterFullError } from '../common/limiter';
import { hmac } from '../common/util';

/**
 * SR-03: the master password never reaches the server. The browser runs Argon2id over it
 * and sends a 32-byte proof derived from the result. Here we hash that proof again with
 * Argon2id before storing it, so a database leak gives nothing that signs anyone in.
 */
@Injectable()
export class PasswordService {
  // A real hash of a random proof, so a sign-in for an unknown email costs the same time.
  private dummyHash: Promise<string>;
  /** SC1: Argon2id is CPU- and memory-heavy, so only a few run at once; a flood gets 503 instead of slowing everyone. */
  private readonly limiter: Limiter;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.limiter = new Limiter(config.argon2.maxConcurrent, config.argon2.maxQueue);
    this.dummyHash = argon2.hash(Buffer.alloc(32, 7), PasswordService.PARAMS);
  }

  private static readonly PARAMS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

  hashProof(proofB64: string): Promise<string> {
    const proof = this.decodeProof(proofB64);
    return this.limited(() => argon2.hash(proof, PasswordService.PARAMS));
  }

  /** Checks the proof against the hash. With no hash (unknown email) a dummy hash is checked, so timing matches. */
  async verifyProof(hash: string | null, proofB64: string): Promise<boolean> {
    const proof = this.decodeProof(proofB64);
    const dummy = await this.dummyHash;
    return this.limited(async () => {
      try {
        return (await argon2.verify(hash ?? dummy, proof)) && hash !== null;
      } catch {
        return false;
      }
    });
  }

  /** Throws BUSY (503) before any work when the queue is full. Call before reserving a lockout attempt. */
  assertCapacity() {
    const { running, waiting } = this.limiter.stats;
    if (running >= this.config.argon2.maxConcurrent && waiting >= this.config.argon2.maxQueue) throw busy();
  }

  private async limited<T>(task: () => Promise<T>): Promise<T> {
    try {
      return await this.limiter.run(task);
    } catch (err) {
      if (err instanceof LimiterFullError) throw busy();
      throw err;
    }
  }

  /** Stable fake salt for emails with no account, so /auth/prelogin reveals nothing (SR-06). */
  fakeSalt(email: string): string {
    return hmac(this.config.serverSecret, `prelogin-salt:${email}`).subarray(0, 16).toString('base64');
  }

  /** The browser must not weaken the agreed Argon2id settings. */
  assertKdfParams(p: KdfParams) {
    const d = this.config.kdfDefaults;
    const ok =
      p?.algorithm === 'argon2id' &&
      Number.isInteger(p.memoryKiB) && p.memoryKiB >= d.memoryKiB && p.memoryKiB <= 1_048_576 &&
      Number.isInteger(p.iterations) && p.iterations >= d.iterations && p.iterations <= 20 &&
      Number.isInteger(p.parallelism) && p.parallelism >= 1 && p.parallelism <= 8;
    if (!ok) throw new AppError(HttpStatus.BAD_REQUEST, 'KDF_PARAMS', 'Key derivation settings are below the agreed minimum.');
    return { algorithm: 'argon2id' as const, memoryKiB: p.memoryKiB, iterations: p.iterations, parallelism: p.parallelism };
  }

  private decodeProof(proofB64: string): Buffer {
    const buf = Buffer.from(proofB64 ?? '', 'base64');
    if (buf.length !== 32) throw new AppError(HttpStatus.BAD_REQUEST, 'BAD_PROOF', 'Password proof must be 32 bytes, base64.');
    return buf;
  }
}

function busy() {
  return new AppError(HttpStatus.SERVICE_UNAVAILABLE, 'BUSY', 'Sign-in is busy. Try again in a few seconds.', { retryAfterSeconds: 2 });
}
