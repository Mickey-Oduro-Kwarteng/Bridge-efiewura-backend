import { Body, Controller, Get, Put, Query, Req } from '@nestjs/common';
import { ApiResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';
import { AuditService } from '../common/audit.service';
import { Auth, RequireAdmin, RequireStepUp } from '../common/auth.guard';
import { AdminAuditQuery, SettingsDto } from '../common/dto';
import { ResolvedSession } from '../common/sessions.service';
import { SettingsService } from '../common/settings.service';
import { clientIp } from '../common/util';
import { AuditLog } from '../entities';
import { AuditListDto, SettingsOutDto } from '../common/api-docs';

/** US-29 (audit log) and US-30 (settings). Admin only; changing settings needs a fresh Face ID check (SR-09). */
@ApiTags('Admin')
@Controller('admin')
@RequireAdmin()
export class AdminAuditController {
  constructor(
    @InjectRepository(AuditLog) private readonly logs: Repository<AuditLog>,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  @Get('audit')
  @ApiOperation({ summary: 'US-29: audit log, filter by person, event and date, newest first' })
  @ApiResponse({ status: 200, type: AuditListDto })
  async list(@Query() q: AdminAuditQuery) {
    const page = q.page ?? 1;
    const pageSize = Math.min(q.pageSize ?? 50, 200);
    const qb = this.logs
      .createQueryBuilder('a')
      .leftJoin('user', 'u', 'u.id = a.user_id')
      .leftJoin('user', 'actor', 'actor.id = a.actor_id')
      .select(['a.id AS id', 'a.event AS event', 'a.created_at AS "createdAt"', 'a.ip AS ip', 'a.detail AS detail'])
      .addSelect(['u.id AS "userId"', 'u.email AS "userEmail"', 'actor.id AS "actorId"', 'actor.email AS "actorEmail"']);
    if (q.userId) qb.andWhere('a.user_id = :userId', { userId: q.userId });
    if (q.event) qb.andWhere('a.event = :event', { event: q.event });
    if (q.from) qb.andWhere('a.created_at >= :from', { from: new Date(q.from) });
    if (q.to) qb.andWhere('a.created_at < :to', { to: endOfDay(q.to) });
    const total = await qb.clone().getCount();
    const items = await qb.orderBy('a.created_at', 'DESC').offset((page - 1) * pageSize).limit(pageSize).getRawMany();
    return { page, pageSize, total, items };
  }

  @Get('settings')
  @ApiOperation({ summary: 'US-30: current rules (allowed email domains, idle timeout, lockout)' })
  @ApiResponse({ status: 200, type: SettingsOutDto })
  get() {
    return this.settings.current();
  }

  @Put('settings')
  @RequireStepUp()
  @ApiOperation({ summary: 'US-30: change rules. Needs Face ID in the last 5 minutes; every change is logged' })
  @ApiResponse({ status: 200, type: SettingsOutDto })
  async put(@Body() dto: SettingsDto, @Auth() auth: ResolvedSession, @Req() req: Request) {
    const { before, after, changed } = await this.settings.update(dto, auth.user.id);
    if (changed.length) {
      await this.audit.log('admin.settings_changed', {
        actorId: auth.user.id,
        ip: clientIp(req),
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
