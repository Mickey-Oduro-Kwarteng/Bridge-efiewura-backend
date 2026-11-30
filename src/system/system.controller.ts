import { Controller, Get, Inject, NotFoundException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthCheck, HealthCheckService, TypeOrmHealthIndicator } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { MailService } from '../common/mail.service';
import { SettingsService } from '../common/settings.service';
import { APP_CONFIG, AppConfig } from '../config/app-config';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const VERSION: string = require('../../package.json').version;
const STARTED = new Date().toISOString();

@ApiTags('System')
@Controller()
@SkipThrottle()
export class SystemController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
    private readonly mail: MailService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly settings: SettingsService,
  ) {}

  @Get('health/live')
  @ApiOperation({ summary: 'Liveness: the process is up. Does not touch the database.' })
  live() {
    return { status: 'ok', version: VERSION, startedAt: STARTED };
  }

  @Get(['health/ready', 'health'])
  @HealthCheck()
  @ApiOperation({ summary: 'Readiness: 200 when the database answers, 503 with db: down when it does not' })
  ready() {
    return this.health.check([() => this.db.pingCheck('db', { timeout: 1500 })]);
  }

  @Get('config')
  @ApiOperation({ summary: 'Public settings the browser needs: email domains, Argon2id defaults, recovery public key' })
  async publicConfig() {
    const settings = await this.settings.current();
    return {
      allowedEmailDomains: settings.allowedEmailDomains,
      kdfDefaults: this.config.kdfDefaults,
      rpId: this.config.rpId,
      recoveryPublicKey: this.config.recoveryPublicKeyPem,
      idleTimeoutMinutes: settings.idleTimeoutMinutes,
      clipboardClearSeconds: 30,
      minPasswordLength: 12,
      vaultMaxItems: this.config.vaultQuota.maxItems,
    };
  }

  /** Local test inbox for frontend development. Only with DEV_INBOX=true, which production refuses. */
  @Get('dev/inbox')
  @ApiOperation({ summary: 'DEV ONLY (DEV_INBOX=true): last emails sent' })
  inbox() {
    if (!this.config.devInbox) throw new NotFoundException();
    return [...this.mail.sent].reverse().slice(0, 20);
  }
}
