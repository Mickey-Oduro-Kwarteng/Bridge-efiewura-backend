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
import { ApiErrors } from './api-docs';
import type { Request } from 'express';
import { SessionStage } from '../models';
import { AppError } from './errors';
import { ResolvedSession, SessionsService } from '../services/sessions.service';
import { SESSION_COOKIE } from './session-cookie';
import { safeEqual } from './util';

const STAGES_KEY = 'gh:stages';
const ADMIN_KEY = 'gh:admin';
const STEP_UP_KEY = 'gh:stepup';
export const STEP_UP_MINUTES = 5;
export const CSRF_HEADER = 'x-csrf-token';

export type AuthedRequest = Request & { auth: ResolvedSession };

/**
 * Requires a session at one of the given stages.
 *  - 'full'    both factors passed (SR-02), or sign-up just completed
 *  - 'partial' password passed, emailed code still needed
 */
export function RequireSession(...stages: SessionStage[]) {
  return applyDecorators(
    SetMetadata(STAGES_KEY, stages),
    UseGuards(SessionGuard),
    ApiCookieAuth(SESSION_COOKIE),
    ApiHeader({ name: CSRF_HEADER, required: false, description: 'Required on POST/PUT/PATCH/DELETE' }),
    ApiErrors('NOT_SIGNED_IN', 'SESSION_STAGE', 'CSRF'),
  );
}

export function RequireAdmin() {
  return applyDecorators(RequireSession('full'), SetMetadata(ADMIN_KEY, true), ApiErrors('FORBIDDEN'));
}

/** SR-09: a full session whose last emailed-code check is at most 5 minutes old (POST /account/step-up/* refreshes it). */
export function RequireStepUp() {
  return applyDecorators(SetMetadata(STEP_UP_KEY, true), ApiErrors('STEP_UP_REQUIRED'));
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

    const stepUp = this.reflector.getAllAndOverride<boolean>(STEP_UP_KEY, [ctx.getHandler(), ctx.getClass()]) ?? false;
    const at = resolved.session.stepUpAt?.getTime() ?? 0;
    if (stepUp && Date.now() - at > STEP_UP_MINUTES * 60_000) {
      throw new AppError(HttpStatus.FORBIDDEN, 'STEP_UP_REQUIRED', 'Confirm with the code we email you to continue.');
    }

    await this.sessions.touch(resolved.session);
    req.auth = resolved;
    return true;
  }
}
