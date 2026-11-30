import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request, Response } from 'express';
import { In, LessThan, Repository } from 'typeorm';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { Session, SessionStage, User } from '../entities';
import { SettingsService } from './settings.service';
import { clientIp, minutesFromNow, randomToken, sha256, userAgent } from './util';

export const SESSION_COOKIE = 'gh_session';

export interface ResolvedSession {
  session: Session;
  user: User;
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
    if (stage === 'enrol') return minutesFromNow(this.config.emailLinkMinutes);
    return minutesFromNow(this.config.partialSessionMinutes);
  }

  /** Creates a session, sets the cookie and returns the CSRF token for the browser. */
  /**
   * Creates a session, sets the cookie and returns the CSRF token for the browser.
   * `stepUp: true` when Face ID was checked to get here, so the next 5 minutes count as a fresh check (SR-09).
   */
  async start(userId: string, stage: SessionStage, req: Request, res: Response, opts: { stepUp?: boolean } = {}): Promise<{ session: Session; csrfToken: string }> {
    const token = randomToken();
    const csrfToken = randomToken();
    const session = await this.sessions.save(
      this.sessions.create({
        tokenHash: sha256(token),
        userId,
        stage,
        csrfToken,
        ip: clientIp(req),
        userAgent: userAgent(req),
        lastSeenAt: new Date(),
        stepUpAt: opts.stepUp ? new Date() : null,
        expiresAt: this.expiryFor(stage),
      }),
    );
    this.setCookie(res, token, session.expiresAt);
    return { session, csrfToken };
  }

  /** Ends the old session and starts a new one at a new stage (new token, so no fixation). */
  async replace(old: Session, stage: SessionStage, req: Request, res: Response, opts: { stepUp?: boolean } = {}) {
    await this.sessions.delete({ id: old.id });
    return this.start(old.userId, stage, req, res, opts);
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

  setCookie(res: Response, token: string, expires: Date) {
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: 'strict',
      path: '/api',
      expires,
    });
  }

  clearCookie(res: Response) {
    res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: this.config.cookieSecure, sameSite: 'strict', path: '/api' });
  }
}
