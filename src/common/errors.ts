import { HttpException, HttpStatus } from '@nestjs/common';

/** Errors carry a stable `code` so the frontend can show the right message. */
export class AppError extends HttpException {
  constructor(status: HttpStatus, code: string, message: string, extra: Record<string, unknown> = {}) {
    super({ statusCode: status, code, message, ...extra }, status);
  }
}

/** The single sign-in error. Never says whether the email exists (SR-06). */
export const invalidCredentials = () =>
  new AppError(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');

export const accountLocked = (until: Date) =>
  new AppError(HttpStatus.LOCKED, 'ACCOUNT_LOCKED', 'Too many failed attempts. Try again later.', {
    retryAfter: until.toISOString(),
  });
