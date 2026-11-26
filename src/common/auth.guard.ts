import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
  applyDecorators,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiCookieAuth, ApiHeader } from '@nestjs/swagger';
import type { Request } from 'express';
import { SessionStage } from '../entities';
import { AppError } from './errors';
import { ResolvedSession, SESSION_COOKIE, SessionsService } from './sessions.service';
import { safeEqual } from './util';

const STAGES_KEY = 'gh:stages';
const ADMIN_KEY = 'gh:admin';
export const CSRF_HEADER = 'x-csrf-token';

export type AuthedRequest = Request & { auth: ResolvedSession };

/**
 * Requires a session at one of the given stages.
 *  - 'full'    both factors passed (SR-02)
 *  - 'partial' password passed, passkey still needed
 *  - 'enrol'   just signed up, may only register the first passkey
 */
export function RequireSession(...stages: SessionStage[]) {
  return applyDecorators(
    SetMetadata(STAGES_KEY, stages),
    UseGuards(SessionGuard),
    ApiCookieAuth(SESSION_COOKIE),
    ApiHeader({ name: CSRF_HEADER, required: false, description: 'Required on POST/PUT/PATCH/DELETE' }),
  );
}

export function RequireAdmin() {
  return applyDecorators(RequireSession('full'), SetMetadata(ADMIN_KEY, true));
}

export const Auth = createParamDecorator((_: unknown, ctx: ExecutionContext): ResolvedSession => {
  return ctx.switchToHttp().getRequest<AuthedRequest>().auth;
});

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const stages = this.reflector.getAllAndOverride<SessionStage[]>(STAGES_KEY, [ctx.getHandler(), ctx.getClass()]) ?? ['full'];
    const adminOnly = this.reflector.getAllAndOverride<boolean>(ADMIN_KEY, [ctx.getHandler(), ctx.getClass()]) ?? false;

    const resolved = await this.sessions.resolve(req.cookies?.[SESSION_COOKIE]);
    if (!resolved) throw new AppError(HttpStatus.UNAUTHORIZED, 'NOT_SIGNED_IN', 'Please sign in.');

    if (!stages.includes(resolved.session.stage)) {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'SESSION_STAGE', 'This step is not available for your session.');
    }

    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const sent = req.headers[CSRF_HEADER];
      if (typeof sent !== 'string' || !safeEqual(sent, resolved.session.csrfToken)) {
        throw new AppError(HttpStatus.FORBIDDEN, 'CSRF', 'Missing or invalid CSRF token.');
      }
    }

    if (adminOnly && resolved.user.role !== 'admin') {
      throw new AppError(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Admins only.');
    }

    await this.sessions.touch(resolved.session);
    req.auth = resolved;
    return true;
  }
}
