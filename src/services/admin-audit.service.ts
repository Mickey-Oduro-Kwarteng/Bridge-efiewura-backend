import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RequestContext } from '../common/request-context';
import { SettingsDto } from '../dtos';
import { AuditLog } from '../models';
import { AuditService } from './audit.service';
import { EffectiveSettings, SettingsService } from './settings.service';

export interface AuditSearch {
  userId?: string;
  event?: string;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

/** US-29 (audit log) and US-30 (settings). */
@Injectable()
export class AdminAuditService {
  constructor(
    @InjectRepository(AuditLog) private readonly logs: Repository<AuditLog>,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /** Newest first, with the email of the person and of whoever acted. */
  async search(s: AuditSearch): Promise<{ total: number; items: Record<string, unknown>[] }> {
    const qb = this.logs
      .createQueryBuilder('a')
      .leftJoin('user', 'u', 'u.id = a.user_id')
      .leftJoin('user', 'actor', 'actor.id = a.actor_id')
      .select(['a.id AS id', 'a.event AS event', 'a.created_at AS "createdAt"', 'a.ip AS ip', 'a.detail AS detail'])
      .addSelect(['u.id AS "userId"', 'u.email AS "userEmail"', 'actor.id AS "actorId"', 'actor.email AS "actorEmail"']);
    if (s.userId) qb.andWhere('a.user_id = :userId', { userId: s.userId });
    if (s.event) qb.andWhere('a.event = :event', { event: s.event });
    if (s.from) qb.andWhere('a.created_at >= :from', { from: new Date(s.from) });
    if (s.to) qb.andWhere('a.created_at < :to', { to: endOfDay(s.to) });
    const total = await qb.clone().getCount();
    const items = await qb.orderBy('a.created_at', 'DESC').offset((s.page - 1) * s.pageSize).limit(s.pageSize).getRawMany();
    return { total, items };
  }

  currentSettings(): Promise<EffectiveSettings> {
    return this.settings.current();
  }

  /** Every change is logged with its before and after values. */
  async updateSettings(dto: SettingsDto, actorId: string, ctx: RequestContext): Promise<EffectiveSettings> {
    const { before, after, changed } = await this.settings.update(dto, actorId);
    if (changed.length) {
      await this.audit.log('admin.settings_changed', {
        actorId,
        ip: ctx.ip,
        detail: Object.fromEntries(changed.map((k) => [k, { from: before[k], to: after[k] }])),
      });
    }
    return after;
  }
}

/** A plain date "to" includes that whole day. */
function endOfDay(v: string): Date {
  const d = new Date(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(d.getTime() + 24 * 3600_000) : d;
}
