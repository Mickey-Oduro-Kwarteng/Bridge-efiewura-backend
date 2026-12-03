import { Inject, Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { APP_CONFIG, AppConfig } from '../config/app-config';

export const SESSION_COOKIE = 'gh_session';

/** Sets and clears the session cookie. Used by controllers only: cookies are an HTTP concern. */
@Injectable()
export class SessionCookie {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  set(res: Response, issued: { token: string; session: { expiresAt: Date } }) {
    res.cookie(SESSION_COOKIE, issued.token, {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: 'strict',
      path: '/api',
      expires: issued.session.expiresAt,
    });
  }

  clear(res: Response) {
    res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: this.config.cookieSecure, sameSite: 'strict', path: '/api' });
  }
}
