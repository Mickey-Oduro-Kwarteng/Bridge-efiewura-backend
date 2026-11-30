import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { User } from '../entities';
import { AuditService } from './audit.service';
import { SettingsService } from './settings.service';
import { AppError, accountLocked } from './errors';
import { HttpStatus } from '@nestjs/common';
import { minutesFromNow } from './util';

const tooManyAttempts = () =>
  new AppError(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_ATTEMPTS', 'Too many attempts at once. Try again in a moment.');

/**
 * 'signin'   SR-06: five failed attempts on either sign-in step lock sign-in for 15 minutes.
 * 'recovery' S4: Face ID recovery has its own counter, so someone typing wrong passwords
 *            for your email cannot also block you from recovering with Face ID.
 */
export type LockoutKind = 'signin' | 'recovery';

const COLUMNS: Record<LockoutKind, { count: string; until: string }> = {
  signin: { count: 'failed_attempts', until: 'locked_until' },
  recovery: { count: 'recovery_failed_attempts', until: 'recovery_locked_until' },
};

export interface AttemptTicket {
  kind: LockoutKind;
  attempt: number;
}

/**
 * S3: an attempt is reserved atomically BEFORE the password or passkey is checked, so
 * parallel guesses cannot all slip in while the counter catches up. At most
 * `maxAttempts` guesses are ever checked per lock window.
 *
 * Unknown emails get the same treatment from an in-memory counter, so the lock message
 * itself never shows whether an account exists. (Per instance: see SC2 in the review.)
 */
@Injectable()
export class LockoutService {
  private readonly phantom = new Map<string, { count: number; until: number }>();

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /** Sign-in rules come from admin settings (US-30); recovery keeps its fixed rules. */
  private async rules(kind: LockoutKind) {
    if (kind === 'recovery') return this.config.recoveryLockout;
    const s = await this.settings.current();
    return { maxAttempts: s.lockoutMaxAttempts, minutes: s.lockoutMinutes };
  }

  /** Reserves one attempt. Throws ACCOUNT_LOCKED when locked or when the window is used up. */
  async reserve(kind: LockoutKind, userId: string | null, email: string): Promise<AttemptTicket> {
    const { maxAttempts, minutes } = await this.rules(kind);
    if (!userId) {
      const key = `${kind}:${email}`;
      const now = Date.now();
      const p = this.phantom.get(key) ?? { count: 0, until: 0 };
      if (p.until > now) throw accountLocked(new Date(p.until));
      if (p.until && p.until <= now) Object.assign(p, { count: 0, until: 0 });
      if (p.count >= maxAttempts) throw tooManyAttempts();
      p.count += 1;
      if (this.phantom.size > 10_000) this.prunePhantoms(now);
      this.phantom.set(key, p);
      return { kind, attempt: p.count };
    }

    const { count, until } = COLUMNS[kind];
    const rows = await this.query(
      `UPDATE "user" SET ${count} = ${count} + 1
        WHERE id = $1 AND (${until} IS NULL OR ${until} <= now())
        RETURNING ${count} AS n`,
      [userId],
    );
    if (!rows.length) throw accountLocked(await this.lockedUntil(kind, userId));
    const attempt = Number(rows[0].n);
    if (attempt > maxAttempts) {
      // The window is taken by failures plus checks still in flight. Give the slot back and refuse
      // this one unchecked. Only real failures lock the account, so parallel correct sign-ins never do.
      await this.query(`UPDATE "user" SET ${count} = GREATEST(${count} - 1, 0) WHERE id = $1`, [userId]);
      throw tooManyAttempts();
    }
    return { kind, attempt };
  }

  /** The reserved attempt failed. Returns the lock end time if this failure locked the account. */
  async failed(ticket: AttemptTicket, userId: string | null, email: string, ip: string | null): Promise<Date | null> {
    const { maxAttempts, minutes } = await this.rules(ticket.kind);
    if (ticket.attempt < maxAttempts) return null;
    if (!userId) {
      const p = this.phantom.get(`${ticket.kind}:${email}`);
      if (!p) return null;
      p.until = Date.now() + minutes * 60_000;
      return new Date(p.until);
    }
    return this.lock(ticket.kind, userId, ip, minutes);
  }

  /** The reserved attempt passed but the flow is not finished (e.g. password ok, passkey next): give it back. */
  async release(ticket: AttemptTicket, userId: string) {
    const { count } = COLUMNS[ticket.kind];
    await this.query(`UPDATE "user" SET ${count} = GREATEST(${count} - 1, 0) WHERE id = $1`, [userId]);
  }

  /** The whole flow succeeded: clear the counter and any lock. */
  async reset(kind: LockoutKind, userId: string) {
    const { count, until } = COLUMNS[kind];
    await this.query(`UPDATE "user" SET ${count} = 0, ${until} = NULL WHERE id = $1`, [userId]);
  }

  private async lock(kind: LockoutKind, userId: string, ip: string | null, minutes: number): Promise<Date> {
    const { count, until } = COLUMNS[kind];
    const lockedUntil = minutesFromNow(minutes);
    // Only the first locker writes and audits; later ones read the existing lock.
    const rows = await this.query(
      `UPDATE "user" SET ${count} = 0, ${until} = $2
        WHERE id = $1 AND (${until} IS NULL OR ${until} <= now())
        RETURNING id`,
      [userId, lockedUntil],
    );
    if (!rows.length) return this.lockedUntil(kind, userId);
    await this.audit.log(kind === 'signin' ? 'account.locked' : 'recovery.locked', { userId, ip, detail: { minutes } });
    return lockedUntil;
  }

  private async lockedUntil(kind: LockoutKind, userId: string): Promise<Date> {
    const rows = await this.query(`SELECT ${COLUMNS[kind].until} AS until FROM "user" WHERE id = $1`, [userId]);
    return rows[0]?.until ? new Date(rows[0].until as string) : minutesFromNow((await this.rules(kind)).minutes);
  }

  /** TypeORM returns [rows, count] for UPDATE … RETURNING and plain rows for SELECT. */
  private async query(sql: string, params: unknown[]): Promise<Record<string, unknown>[]> {
    const raw = await this.users.query(sql, params);
    return Array.isArray(raw[0]) ? raw[0] : raw;
  }

  /** Keeps memory bounded: entries that are not currently locked are dropped first. */
  private prunePhantoms(now: number) {
    for (const [k, v] of this.phantom) if (v.until <= now) this.phantom.delete(k);
  }
}
