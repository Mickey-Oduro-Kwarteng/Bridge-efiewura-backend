import { DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { TerminusModule } from '@nestjs/terminus';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import { LoggerModule } from 'nestjs-pino';
import { SessionGuard } from './common/auth.guard';
import { SessionCookie } from './common/session-cookie';
import { APP_CONFIG, AppConfig } from './config/app-config';
import { AccountController } from './controllers/account.controller';
import { AdminAuditController } from './controllers/admin-audit.controller';
import { AdminRecoveriesController } from './controllers/admin-recoveries.controller';
import { AdminController } from './controllers/admin.controller';
import { AuthController } from './controllers/auth.controller';
import { FullRecoveryController } from './controllers/full-recovery.controller';
import { SecurityController } from './controllers/security.controller';
import { SignupController } from './controllers/signup.controller';
import { SystemController } from './controllers/system.controller';
import { VaultController } from './controllers/vault.controller';
import { MIGRATIONS } from './migrations';
import { ENTITIES } from './models';
import { AccountService } from './services/account.service';
import { AdminAuditService } from './services/admin-audit.service';
import { AdminRecoveriesService } from './services/admin-recoveries.service';
import { AdminUsersService } from './services/admin-users.service';
import { AlertsService } from './services/alerts.service';
import { AuditService } from './services/audit.service';
import { AuthService } from './services/auth.service';
import { FullRecoveryService } from './services/full-recovery.service';
import { Housekeeping } from './services/housekeeping.service';
import { LockoutService } from './services/lockout.service';
import { MailService } from './services/mail.service';
import { OtpService } from './services/otp.service';
import { PasswordService } from './services/password.service';
import { RecoveryKeyClient } from './services/recovery-key.client';
import { SecurityService } from './services/security.service';
import { SessionsService } from './services/sessions.service';
import { SettingsService } from './services/settings.service';
import { SignupService } from './services/signup.service';
import { VaultService } from './services/vault.service';

/** Kept here for tests and scripts that import it from the app module. */
export { Housekeeping };

/**
 * MVC layout:
 *   models/       database tables (TypeORM entities)
 *   views/        what each endpoint returns (Swagger schemas + builders)
 *   controllers/  HTTP only: read the request, call a service, return a view
 *   services/     business rules and database access
 *   dtos/         what each endpoint accepts (validated before a controller runs)
 */

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        // O3: JSON logs, one line per request, with a request ID that is echoed back in x-request-id.
        LoggerModule.forRoot({
          pinoHttp: {
            level: config.logLevel,
            genReqId: (req: IncomingMessage, res: ServerResponse) => {
              const given = req.headers['x-request-id'];
              const id = typeof given === 'string' && /^[\w-]{8,64}$/.test(given) ? given : randomUUID();
              res.setHeader('x-request-id', id);
              return id;
            },
            customProps: () => ({ service: 'gatehouse-api' }),
            // Never log secrets: cookies, CSRF tokens, bodies (proofs, ciphertext, tokens).
            redact: { paths: ['req.headers.cookie', 'req.headers["x-csrf-token"]', 'req.headers.authorization', 'res.headers["set-cookie"]'], censor: '[redacted]' },
            serializers: {
              req: (req: { id: string; method: string; url: string; remoteAddress?: string }) => ({
                id: req.id,
                method: req.method,
                // drop query strings: they can carry one-time tokens
                url: req.url.split('?')[0],
                ip: req.remoteAddress,
              }),
              res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
            },
            customLogLevel: (_req: IncomingMessage, res: ServerResponse, err?: Error) =>
              err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
          },
        }),
        TerminusModule,
        TypeOrmModule.forRoot({
          type: 'postgres',
          url: config.databaseUrl,
          entities: ENTITIES,
          migrations: MIGRATIONS,
          // O2: production runs `npm run migration:run` as a release step instead (RUN_MIGRATIONS=false).
          migrationsRun: config.runMigrationsOnBoot,
          synchronize: false,
          logging: ['error'],
          extra: { statement_timeout: 10_000 },
        }),
        TypeOrmModule.forFeature(ENTITIES),
        // Per-IP limits; per-account protection comes from the lockout (SR-06).
        ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),
      ],
      controllers: [
        SystemController,
        SignupController,
        AuthController,
        VaultController,
        AccountController,
        AdminController,
        SecurityController,
        AdminAuditController,
        AdminRecoveriesController,
        FullRecoveryController,
      ],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        // Rate limits are on everywhere except most automated tests, which sign up many people from one IP
        // (test/rate-limit.e2e.spec.ts turns them on with RATE_LIMIT=true to prove they work).
        ...(config.rateLimit ? [{ provide: APP_GUARD, useClass: ThrottlerGuard }] : []),
        Reflector,
        SessionGuard,
        SessionCookie,
        // shared services
        SessionsService,
        AuditService,
        MailService,
        PasswordService,
        LockoutService,
        OtpService,
        AlertsService,
        SettingsService,
        RecoveryKeyClient,
        Housekeeping,
        // one service per feature
        SignupService,
        AuthService,
        VaultService,
        AccountService,
        FullRecoveryService,
        SecurityService,
        AdminUsersService,
        AdminAuditService,
        AdminRecoveriesService,
      ],
    };
  }
}
