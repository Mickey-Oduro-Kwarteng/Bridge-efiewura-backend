import { Controller, Get, Inject, NotFoundException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { DataSource } from 'typeorm';
import { MailService } from '../common/mail.service';
import { APP_CONFIG, AppConfig } from '../config/app-config';

@ApiTags('System')
@Controller()
export class SystemController {
  constructor(
    private readonly dataSource: DataSource,
    private readonly mail: MailService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('health')
  @SkipThrottle()
  @ApiOperation({ summary: 'Service health' })
  async health() {
    await this.dataSource.query('SELECT 1');
    return { status: 'ok', db: 'ok', time: new Date().toISOString() };
  }

  @Get('config')
  @ApiOperation({ summary: 'Public settings the browser needs: email domains, Argon2id defaults, recovery public key' })
  publicConfig() {
    return {
      allowedEmailDomains: this.config.allowedDomains,
      kdfDefaults: this.config.kdfDefaults,
      rpId: this.config.rpId,
      recoveryPublicKey: this.config.recoveryPublicKeyPem,
      idleTimeoutMinutes: this.config.idleTimeoutMinutes,
      clipboardClearSeconds: 30,
      minPasswordLength: 12,
    };
  }

  /** Local test inbox for frontend development. Not available in production. */
  @Get('dev/inbox')
  @ApiOperation({ summary: 'DEV ONLY: last emails sent (local test inbox)' })
  inbox() {
    if (!['development', 'test'].includes(this.config.env)) throw new NotFoundException();
    return [...this.mail.sent].reverse().slice(0, 20);
  }
}
