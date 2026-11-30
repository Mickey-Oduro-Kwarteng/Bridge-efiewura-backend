import { DynamicModule, Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { randomUUID } from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import { LoggerModule } from 'nestjs-pino';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { AccountController } from './account/account.controller';
import { AdminAuditController } from './admin/admin-audit.controller';
import { AdminRecoveriesController } from './admin/admin-recoveries.controller';
import { AdminController } from './admin/admin.controller';
import { AuthController } from './auth/auth.controller';
import { AlertsService } from './common/alerts.service';
import { AuditService } from './common/audit.service';
import { SessionGuard } from './common/auth.guard';
import { LockoutService } from './common/lockout.service';
import { MailService } from './common/mail.service';
import { PasswordService } from './common/password.service';
import { SessionsService } from './common/sessions.service';
import { RecoveryKeyClient } from './common/recovery-key.client';
import { SettingsService } from './common/settings.service';
import { WebAuthnService } from './common/webauthn.service';
import { APP_CONFIG, AppConfig } from './config/app-config';
import { EmailToken, ENTITIES, VaultItem } from './entities';
import { MIGRATIONS } from './migrations';
import { PasskeysController } from './passkeys/passkeys.controller';
import { FullRecoveryController } from './recovery/full-recovery.controller';
import { RecoveryController } from './recovery/recovery.controller';
import { SecurityController } from './security/security.controller';
import { SignupController } from './signup/signup.controller';
import { SystemController } from './system/system.controller';
import { TRASH_DAYS, VaultController } from './vault/vault.controller';

/** Clears expired sessions, challenges and email links every 10 minutes. */
@Injectable()
export class Housekeeping implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Housekeeping');
  private timer?: NodeJS.Timeout;
  constructor(
    private readonly sessions: SessionsService,
    private readonly webauthn: WebAuthnService,
    @InjectRepository(EmailToken) private readonly tokens: Repository<EmailToken>,
    @InjectRepository(VaultItem) private readonly items: Repository<VaultItem>,
  ) {}
  onModuleInit() {
    this.timer = setInterval(
      () => void this.run().catch((err: Error) => this.logger.error({ msg: 'cleanup failed', err: err.message })),
      10 * 60_000,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  /** Public so tests (and an ops script) can run it on demand. */
  async run() {
    await this.sessions.purgeExpired();
    await this.webauthn.purgeExpired();
    await this.tokens.delete({ expiresAt: LessThan(new Date(Date.now() - 24 * 3600_000)) });
    // US-13: wipe items that have been in the trash for 30 days (the row stays as a sync tombstone).
    await this.items
      .createQueryBuilder()
      .update()
      .set({ encryptedData: '', purgedAt: () => 'now()' })
      .where('deleted_at < :cutoff AND purged_at IS NULL', { cutoff: new Date(Date.now() - TRASH_DAYS * 24 * 3600_000) })
      .execute();
  }
}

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
        PasskeysController,
        AuthController,
        VaultController,
        AccountController,
        RecoveryController,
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
        SessionsService,
        AuditService,
        MailService,
        PasswordService,
        LockoutService,
        WebAuthnService,
        AlertsService,
        SettingsService,
        RecoveryKeyClient,
        Housekeeping,
      ],
    };
  }
}
