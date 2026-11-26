import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { User } from '../entities';
import { AuditService } from './audit.service';
import { accountLocked } from './errors';
import { minutesFromNow } from './util';

/**
 * SR-06: five failed attempts on either sign-in step lock the account for 15 minutes.
 * Unknown emails get the same treatment from an in-memory counter, so the lock message
 * itself never shows whether an account exists.
 */
@Injectable()
export class LockoutService {
  private readonly phantom = new Map<string, { count: number; until: number }>();

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly audit: AuditService,
  ) {}

  /** Throws ACCOUNT_LOCKED while locked. */
  assertNotLocked(user: User | null, email: string) {
    if (user) {
      if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) throw accountLocked(user.lockedUntil);
      return;
    }
    const p = this.phantom.get(email);
    if (p && p.until > Date.now()) throw accountLocked(new Date(p.until));
  }

  /** Records a failure. Returns the lock end time if this failure locked the account. */
  async recordFailure(user: User | null, email: string, ip: string | null): Promise<Date | null> {
    const { maxAttempts, minutes } = this.config.lockout;
    if (!user) {
      const p = this.phantom.get(email) ?? { count: 0, until: 0 };
      p.count += 1;
      if (p.count >= maxAttempts) {
        p.count = 0;
        p.until = Date.now() + minutes * 60_000;
      }
      this.phantom.set(email, p);
      if (this.phantom.size > 10_000) this.phantom.clear();
      return p.until > Date.now() ? new Date(p.until) : null;
    }
    // Atomic increment so parallel guesses all count.
    const raw = await this.users.query(
      `UPDATE "user" SET failed_attempts = failed_attempts + 1 WHERE id = $1 RETURNING failed_attempts`,
      [user.id],
    );
    const attempts: number = raw[0]?.[0]?.failed_attempts ?? raw[0]?.failed_attempts;
    if (attempts >= maxAttempts) {
      const until = minutesFromNow(minutes);
      await this.users.update({ id: user.id }, { failedAttempts: 0, lockedUntil: until });
      await this.audit.log('account.locked', { userId: user.id, ip, detail: { minutes } });
      return until;
    }
    return null;
  }

  async reset(userId: string) {
    await this.users.update({ id: userId }, { failedAttempts: 0, lockedUntil: null });
  }
}
