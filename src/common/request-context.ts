import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { clientIp, userAgent } from './util';

/**
 * Who is calling, as plain values. Controllers read it from the HTTP request with @Ctx() and
 * pass it to services, so services never touch Express objects.
 */
export interface RequestContext {
  ip: string | null;
  userAgent: string | null;
}

export const Ctx = createParamDecorator((_: unknown, ctx: ExecutionContext): RequestContext => {
  const req = ctx.switchToHttp().getRequest<Request>();
  return { ip: clientIp(req), userAgent: userAgent(req) };
});
