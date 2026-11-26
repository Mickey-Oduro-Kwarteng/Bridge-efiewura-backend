import { DynamicModule, Injectable, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { AccountController } from './account/account.controller';
import { AdminController } from './admin/admin.controller';
import { AuthController } from './auth/auth.controller';
import { AuditService } from './common/audit.service';
import { SessionGuard } from './common/auth.guard';
import { LockoutService } from './common/lockout.service';
import { MailService } from './common/mail.service';
import { PasswordService } from './common/password.service';
import { SessionsService } from './common/sessions.service';
import { WebAuthnService } from './common/webauthn.service';
import { APP_CONFIG, AppConfig } from './config/app-config';
import { EmailToken, ENTITIES } from './entities';
import { MIGRATIONS } from './migrations';
import { PasskeysController } from './passkeys/passkeys.controller';
import { RecoveryController } from './recovery/recovery.controller';
import { SignupController } from './signup/signup.controller';
import { SystemController } from './system/system.controller';
import { VaultController } from './vault/vault.controller';

/** Clears expired sessions, challenges and email links every 10 minutes. */
@Injectable()
class Housekeeping implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(
    private readonly sessions: SessionsService,
    private readonly webauthn: WebAuthnService,
    @InjectRepository(EmailToken) private readonly tokens: Repository<EmailToken>,
  ) {}
  onModuleInit() {
    this.timer = setInterval(() => void this.run().catch(() => undefined), 10 * 60_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  async run() {
    await this.sessions.purgeExpired();
    await this.webauthn.purgeExpired();
    await this.tokens.delete({ expiresAt: LessThan(new Date(Date.now() - 24 * 3600_000)) });
  }
}

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        TypeOrmModule.forRoot({
          type: 'postgres',
          url: config.databaseUrl,
          entities: ENTITIES,
          migrations: MIGRATIONS,
          migrationsRun: true,
          synchronize: false,
          logging: ['error'],
        }),
        TypeOrmModule.forFeature(ENTITIES),
        // Per-IP limits; per-account protection comes from the lockout (SR-06).
        ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: config.env === 'test' ? 10_000 : 120 }]),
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
      ],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        // Rate limits are on everywhere except the e2e test run, which signs up many people from one IP.
        ...(config.env === 'test' ? [] : [{ provide: APP_GUARD, useClass: ThrottlerGuard }]),
        Reflector,
        SessionGuard,
        SessionsService,
        AuditService,
        MailService,
        PasswordService,
        LockoutService,
        WebAuthnService,
        Housekeeping,
      ],
    };
  }
}
