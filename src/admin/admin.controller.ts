import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Brackets, Repository } from 'typeorm';
import { AuditService } from '../common/audit.service';
import { Auth, RequireAdmin, RequireStepUp } from '../common/auth.guard';
import { AdminUserPatchDto, AdminUsersQuery } from '../common/dto';
import { AppError } from '../common/errors';
import { ResolvedSession, SessionsService } from '../common/sessions.service';
import { clientIp } from '../common/util';
import { Passkey, User } from '../entities';
import { AdminUserDto, AdminUserListDto, ApiErrors, EndedDto } from '../common/api-docs';

/**
 * Admin controls (US-26 to US-28). SR-05: nothing here selects or returns vault data,
 * wrapped keys, auth hashes or salts. Responses are built field by field.
 * Every change needs a fresh Face ID check in the last 5 minutes (SR-09, GH-19).
 */
@ApiTags('Admin')
@Controller('admin/users')
@RequireAdmin()
export class AdminController {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Passkey) private readonly passkeys: Repository<Passkey>,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List staff; search by name or email, filter by status' })
  @ApiResponse({ status: 200, type: AdminUserListDto })
  async list(@Query() query: AdminUsersQuery) {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 25, 100);
    const qb = this.users
      .createQueryBuilder('u')
      .select(['u.id', 'u.email', 'u.name', 'u.role', 'u.active', 'u.enrolled', 'u.failedAttempts', 'u.lockedUntil', 'u.createdAt', 'u.lastLoginAt'])
      .where('u.enrolled = true');
    if (query.q) {
      const q = `%${query.q.toLowerCase().replace(/[%_\\]/g, '\\$&')}%`;
      qb.andWhere(new Brackets((w) => w.where('lower(u.email) LIKE :q', { q }).orWhere('lower(u.name) LIKE :q', { q })));
    }
    if (query.status === 'active') qb.andWhere('u.active = true AND (u.lockedUntil IS NULL OR u.lockedUntil < now())');
    if (query.status === 'disabled') qb.andWhere('u.active = false');
    if (query.status === 'locked') qb.andWhere('u.lockedUntil > now()');
    const [rows, total] = await qb.orderBy('u.name', 'ASC').skip((page - 1) * pageSize).take(pageSize).getManyAndCount();
    const ids = rows.map((r) => r.id);
    const sessionCounts = await this.sessions.countForUsers(ids);
    const deviceCounts = new Map<string, number>();
    if (ids.length) {
      const raw = await this.passkeys
        .createQueryBuilder('p')
        .select('p.user_id', 'userId')
        .addSelect('count(*)', 'n')
        .where('p.user_id IN (:...ids)', { ids })
        .groupBy('p.user_id')
        .getRawMany<{ userId: string; n: string }>();
      raw.forEach((r) => deviceCounts.set(r.userId, Number(r.n)));
    }
    return {
      page,
      pageSize,
      total,
      items: rows.map((u) => ({
        ...summary({ ...u, deviceCount: deviceCounts.get(u.id) ?? 0 }),
        activeSessions: sessionCounts.get(u.id) ?? 0,
      })),
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Staff details: devices, sessions, lockout' })
  @ApiResponse({ status: 200, type: AdminUserDto })
  @ApiErrors('NOT_FOUND')
  async details(@Param('id', ParseUUIDPipe) id: string) {
    const user = await this.find(id);
    const devices = await this.passkeys.find({
      where: { userId: id },
      select: { id: true, deviceName: true, createdAt: true, lastUsedAt: true },
      order: { createdAt: 'ASC' },
    });
    const sessionCounts = await this.sessions.countForUsers([id]);
    return {
      ...summary({ ...user, deviceCount: devices.length }),
      activeSessions: sessionCounts.get(id) ?? 0,
      devices: devices.map((d) => ({ id: d.id, deviceName: d.deviceName, createdAt: d.createdAt, lastUsedAt: d.lastUsedAt })),
    };
  }

  @Patch(':id')
  @RequireStepUp()
  @ApiOperation({ summary: 'Disable, enable or change role (US-27). Disabling signs them out everywhere at once (SR-15)' })
  @ApiResponse({ status: 200, type: AdminUserDto })
  @ApiErrors('NOT_FOUND', 'SELF_CHANGE', 'NOTHING_TO_CHANGE')
  async patch(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminUserPatchDto, @Auth() auth: ResolvedSession, @Req() req: Request) {
    if (dto.active === undefined && dto.role === undefined) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'NOTHING_TO_CHANGE', 'Send active and/or role.');
    }
    if (id === auth.user.id) {
      throw new AppError(HttpStatus.FORBIDDEN, 'SELF_CHANGE', 'You cannot disable yourself or change your own role.');
    }
    const user = await this.find(id);
    const ip = clientIp(req);
    const actorId = auth.user.id;

    if (dto.active !== undefined && dto.active !== user.active) {
      await this.users.update({ id }, { active: dto.active });
      if (!dto.active) {
        const ended = await this.sessions.endAll(id);
        await this.audit.log('admin.user_disabled', { userId: id, actorId, ip, detail: { sessionsEnded: ended } });
      } else {
        await this.audit.log('admin.user_enabled', { userId: id, actorId, ip });
      }
    }
    if (dto.role !== undefined && dto.role !== user.role) {
      await this.users.update({ id }, { role: dto.role });
      await this.audit.log('admin.role_changed', { userId: id, actorId, ip, detail: { from: user.role, to: dto.role } });
    }
    return this.details(id);
  }

  @Post(':id/unlock')
  @RequireStepUp()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Clear a lockout (US-28)' })
  @ApiResponse({ status: 200, type: AdminUserDto })
  @ApiErrors('NOT_FOUND')
  async unlock(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession, @Req() req: Request) {
    await this.find(id);
    await this.users.update({ id }, { failedAttempts: 0, lockedUntil: null });
    await this.audit.log('admin.user_unlocked', { userId: id, actorId: auth.user.id, ip: clientIp(req) });
    return this.details(id);
  }

  @Post(':id/sessions/revoke')
  @RequireStepUp()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign someone out everywhere (US-28)' })
  @ApiErrors('NOT_FOUND')
  @ApiResponse({ status: 200, type: EndedDto })
  async revoke(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession, @Req() req: Request) {
    await this.find(id);
    const ended = await this.sessions.endAll(id);
    await this.audit.log('admin.sessions_revoked', { userId: id, actorId: auth.user.id, ip: clientIp(req), detail: { ended } });
    return { ended };
  }

  private async find(id: string): Promise<User> {
    const user = await this.users.findOne({
      where: { id, enrolled: true },
      select: { id: true, email: true, name: true, role: true, active: true, enrolled: true, failedAttempts: true, lockedUntil: true, createdAt: true, lastLoginAt: true },
    });
    if (!user) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Staff member not found.');
    return user;
  }
}

function summary(u: User & { deviceCount?: number }) {
  const locked = !!u.lockedUntil && u.lockedUntil.getTime() > Date.now();
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    status: !u.active ? 'disabled' : locked ? 'locked' : 'active',
    active: u.active,
    lockedUntil: locked ? u.lockedUntil : null,
    failedAttempts: u.failedAttempts,
    devices: u.deviceCount ?? 0,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
  };
}
