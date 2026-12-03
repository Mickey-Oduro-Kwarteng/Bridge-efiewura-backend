import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { AppError } from '../common/errors';
import { RequestContext } from '../common/request-context';
import { AdminUserPatchDto } from '../dtos';
import { User } from '../models';
import { AuditService } from './audit.service';
import { SessionsService } from './sessions.service';

export interface StaffSearch {
  q?: string;
  status?: 'active' | 'disabled' | 'locked';
  page: number;
  pageSize: number;
}

/** Only the fields an admin may see: never hashes, salts, wrapped keys or vault data (SR-05). */
const SAFE_FIELDS = ['id', 'email', 'name', 'role', 'active', 'enrolled', 'failedAttempts', 'lockedUntil', 'createdAt', 'lastLoginAt'] as const;

/**
 * Admin controls (US-26 to US-28). Every change needs a fresh emailed-code check (SR-09, GH-19),
 * enforced on the controller. Disabling someone signs them out everywhere at once (SR-15).
 */
@Injectable()
export class AdminUsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
  ) {}

  /** Staff (finished sign-ups only), with active-session counts per person. */
  async search(s: StaffSearch): Promise<{ rows: User[]; total: number; sessions: Map<string, number> }> {
    const qb = this.users
      .createQueryBuilder('u')
      .select(SAFE_FIELDS.map((f) => `u.${f}`))
      .where('u.enrolled = true');
    if (s.q) {
      const q = `%${s.q.toLowerCase().replace(/[%_\\]/g, '\\$&')}%`;
      qb.andWhere(new Brackets((w) => w.where('lower(u.email) LIKE :q', { q }).orWhere('lower(u.name) LIKE :q', { q })));
    }
    if (s.status === 'active') qb.andWhere('u.active = true AND (u.lockedUntil IS NULL OR u.lockedUntil < now())');
    if (s.status === 'disabled') qb.andWhere('u.active = false');
    if (s.status === 'locked') qb.andWhere('u.lockedUntil > now()');
    const [rows, total] = await qb.orderBy('u.name', 'ASC').skip((s.page - 1) * s.pageSize).take(s.pageSize).getManyAndCount();
    const ids = rows.map((r) => r.id);
    const sessions = await this.sessions.countForUsers(ids);
    return { rows, total, sessions };
  }

  /** One staff member and how many sessions they have open. */
  async details(id: string): Promise<{ user: User; activeSessions: number }> {
    const user = await this.find(id);
    const sessionCounts = await this.sessions.countForUsers([id]);
    return { user, activeSessions: sessionCounts.get(id) ?? 0 };
  }

  /** US-27: disable, enable or change role. Admins can't change themselves. */
  async update(id: string, dto: AdminUserPatchDto, actorId: string, ctx: RequestContext): Promise<void> {
    if (dto.active === undefined && dto.role === undefined) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'NOTHING_TO_CHANGE', 'Send active and/or role.');
    }
    if (id === actorId) {
      throw new AppError(HttpStatus.FORBIDDEN, 'SELF_CHANGE', 'You cannot disable yourself or change your own role.');
    }
    const user = await this.find(id);

    if (dto.active !== undefined && dto.active !== user.active) {
      await this.users.update({ id }, { active: dto.active });
      if (!dto.active) {
        const ended = await this.sessions.endAll(id);
        await this.audit.log('admin.user_disabled', { userId: id, actorId, ip: ctx.ip, detail: { sessionsEnded: ended } });
      } else {
        await this.audit.log('admin.user_enabled', { userId: id, actorId, ip: ctx.ip });
      }
    }
    if (dto.role !== undefined && dto.role !== user.role) {
      await this.users.update({ id }, { role: dto.role });
      await this.audit.log('admin.role_changed', { userId: id, actorId, ip: ctx.ip, detail: { from: user.role, to: dto.role } });
    }
  }

  /** US-28: clear a lockout. */
  async unlock(id: string, actorId: string, ctx: RequestContext): Promise<void> {
    await this.find(id);
    await this.users.update({ id }, { failedAttempts: 0, lockedUntil: null });
    await this.audit.log('admin.user_unlocked', { userId: id, actorId, ip: ctx.ip });
  }

  /** US-28: sign someone out everywhere. Returns how many sessions ended. */
  async revokeSessions(id: string, actorId: string, ctx: RequestContext): Promise<number> {
    await this.find(id);
    const ended = await this.sessions.endAll(id);
    await this.audit.log('admin.sessions_revoked', { userId: id, actorId, ip: ctx.ip, detail: { ended } });
    return ended;
  }

  private async find(id: string): Promise<User> {
    const user = await this.users.findOne({
      where: { id, enrolled: true },
      select: Object.fromEntries(SAFE_FIELDS.map((f) => [f, true])),
    });
    if (!user) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Staff member not found.');
    return user;
  }
}
