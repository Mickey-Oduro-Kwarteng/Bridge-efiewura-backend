import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { Session, SessionStage, User } from '../models';
import { SettingsService } from './settings.service';
import { RequestContext } from '../common/request-context';
import { minutesFromNow, randomToken, sha256 } from '../common/util';

export interface ResolvedSession {
  session: Session;
  user: User;
}

/** A new session. The controller puts `token` in the cookie and sends `csrfToken` to the browser. */
export interface IssuedSession {
  session: Session;
  token: string;
  csrfToken: string;
}

@Injectable()
export class SessionsService {
  constructor(
    @InjectRepository(Session) private readonly sessions: Repository<Session>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly settings: SettingsService,
  ) {}

  private expiryFor(stage: SessionStage): Date {
    if (stage === 'full') return minutesFromNow(this.config.fullSessionHours * 60);
    return minutesFromNow(this.config.partialSessionMinutes);
  }

  /**
   * Creates a session. The caller sets the cookie from the returned token.
   * `stepUp: true` when an emailed code was checked to get here, so the next 5 minutes count as a fresh check (SR-09).
   */
  async start(userId: string, stage: SessionStage, ctx: RequestContext, opts: { stepUp?: boolean } = {}): Promise<IssuedSession> {
    const token = randomToken();
    const csrfToken = randomToken();
    const session = await this.sessions.save(
      this.sessions.create({
        tokenHash: sha256(token),
        userId,
        stage,
        csrfToken,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
        lastSeenAt: new Date(),
        stepUpAt: opts.stepUp ? new Date() : null,
        expiresAt: this.expiryFor(stage),
      }),
    );
    return { session, token, csrfToken };
  }

  /** Ends the old session and starts a new one at a new stage (new token, so no fixation). */
  async replace(old: Session, stage: SessionStage, ctx: RequestContext, opts: { stepUp?: boolean } = {}): Promise<IssuedSession> {
    await this.sessions.delete({ id: old.id });
    return this.start(old.userId, stage, ctx, opts);
  }

  async markStepUp(sessionId: string) {
    await this.sessions.update({ id: sessionId }, { stepUpAt: new Date() });
  }

  async listForUser(userId: string) {
    return this.sessions.find({ where: { userId, stage: 'full' }, order: { lastSeenAt: 'DESC' } });
  }

  /** Ends every session for the user except one (e.g. after a password change). */
  async endAllExcept(userId: string, keepSessionId: string): Promise<number> {
    const result = await this.sessions.createQueryBuilder().delete().where('user_id = :userId AND id <> :keep', { userId, keep: keepSessionId }).execute();
    return result.affected ?? 0;
  }

  async endOne(userId: string, sessionId: string): Promise<boolean> {
    const result = await this.sessions.delete({ id: sessionId, userId });
    return !!result.affected;
  }

  async resolve(token: string | undefined): Promise<ResolvedSession | null> {
    if (!token) return null;
    const session = await this.sessions.findOne({ where: { tokenHash: sha256(token) }, relations: { user: true } });
    if (!session) return null;
    const now = Date.now();
    const idleLimit = (await this.settings.current()).idleTimeoutMinutes * 60_000;
    const expired = session.expiresAt.getTime() < now;
    const idle = session.stage === 'full' && now - session.lastSeenAt.getTime() > idleLimit;
    if (expired || idle || !session.user.active) {
      await this.sessions.delete({ id: session.id });
      return null;
    }
    return { session, user: session.user };
  }

  async touch(session: Session) {
    // Avoid a write on every request: only refresh after 30 seconds.
    if (Date.now() - session.lastSeenAt.getTime() > 30_000) {
      await this.sessions.update({ id: session.id }, { lastSeenAt: new Date() });
    }
  }

  async end(sessionId: string) {
    await this.sessions.delete({ id: sessionId });
  }

  /** SR-15: ends every session for the user at once. Returns how many ended. */
  async endAll(userId: string): Promise<number> {
    const result = await this.sessions.delete({ userId });
    return result.affected ?? 0;
  }

  async countForUsers(userIds: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (!userIds.length) return map;
    const rows = await this.sessions
      .createQueryBuilder('s')
      .select('s.user_id', 'userId')
      .addSelect('count(*)', 'n')
      .where({ userId: In(userIds), stage: 'full' })
      .groupBy('s.user_id')
      .getRawMany<{ userId: string; n: string }>();
    rows.forEach((r) => map.set(r.userId, Number(r.n)));
    return map;
  }

  async purgeExpired() {
    await this.sessions.delete({ expiresAt: LessThan(new Date()) });
  }
}
