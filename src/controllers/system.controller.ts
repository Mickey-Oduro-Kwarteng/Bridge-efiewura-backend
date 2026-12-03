import { Controller, Get, Inject, NotFoundException } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { HealthCheck, HealthCheckService, TypeOrmHealthIndicator } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { MailService } from '../services/mail.service';
import { SettingsService } from '../services/settings.service';
import { DevMailDto, LiveDto, liveView, PublicConfigDto, publicConfigView } from '../views';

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
    private readonly settings: SettingsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('health/live')
  @ApiOperation({ summary: 'Liveness: the process is up. Does not touch the database.' })
  @ApiResponse({ status: 200, type: LiveDto })
  live() {
    return liveView(VERSION, STARTED);
  }

  @Get(['health/ready', 'health'])
  @HealthCheck()
  @ApiOperation({ summary: 'Readiness: 200 when the database answers, 503 with db: down when it does not' })
  ready() {
    return this.health.check([() => this.db.pingCheck('db', { timeout: 1500 })]);
  }

  @Get('config')
  @ApiOperation({ summary: 'Public settings the browser needs: email domains, Argon2id defaults, recovery public key' })
  @ApiResponse({ status: 200, type: PublicConfigDto })
  async publicConfig() {
    return publicConfigView(await this.settings.current(), this.config);
  }

  /** Local test inbox for frontend development. Only with DEV_INBOX=true, which production refuses. */
  @Get('dev/inbox')
  @ApiOperation({ summary: 'DEV ONLY (DEV_INBOX=true): last emails sent' })
  @ApiResponse({ status: 200, type: [DevMailDto] })
  inbox() {
    if (!this.config.devInbox) throw new NotFoundException();
    return [...this.mail.sent].reverse().slice(0, 20);
  }
}
