import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { Setting } from '../entities';

/** Rules admins can change (US-30). Anything not saved falls back to the environment defaults. */
export interface EffectiveSettings {
  allowedEmailDomains: string[];
  idleTimeoutMinutes: number;
  lockoutMaxAttempts: number;
  lockoutMinutes: number;
}

const KEYS: (keyof EffectiveSettings)[] = ['allowedEmailDomains', 'idleTimeoutMinutes', 'lockoutMaxAttempts', 'lockoutMinutes'];
const CACHE_MS = 15_000;

/** One place for adjustable rules, read from the `setting` table with a short cache (M6). */
@Injectable()
export class SettingsService {
  private cache: { at: number; value: EffectiveSettings } | null = null;

  constructor(
    @InjectRepository(Setting) private readonly repo: Repository<Setting>,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  defaults(): EffectiveSettings {
    return {
      allowedEmailDomains: this.config.allowedDomains,
      idleTimeoutMinutes: this.config.idleTimeoutMinutes,
      lockoutMaxAttempts: this.config.lockout.maxAttempts,
      lockoutMinutes: this.config.lockout.minutes,
    };
  }

  async current(): Promise<EffectiveSettings> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.value;
    const rows = await this.repo.find({ where: { key: In(KEYS) } });
    const value = { ...this.defaults() } as Record<string, unknown>;
    for (const r of rows) value[r.key] = r.value;
    this.cache = { at: Date.now(), value: value as unknown as EffectiveSettings };
    return this.cache.value;
  }

  /** Saves the changed keys. Returns { before, after } for the audit log. */
  async update(patch: Partial<EffectiveSettings>, actorId: string) {
    const before = await this.current();
    const changed = KEYS.filter((k) => patch[k] !== undefined && JSON.stringify(patch[k]) !== JSON.stringify(before[k]));
    for (const key of changed) {
      const value = key === 'allowedEmailDomains' ? (patch[key] as string[]).map((d) => d.toLowerCase()) : patch[key];
      await this.repo.save({ key, value, updatedBy: actorId });
    }
    this.cache = null;
    return { before, after: await this.current(), changed };
  }
}
