import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';
import { AuditService } from '../common/audit.service';
import { TokenDto } from '../common/dto';
import { AppError } from '../common/errors';
import { MailService } from '../common/mail.service';
import { SessionsService } from '../common/sessions.service';
import { clientIp, sha256 } from '../common/util';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { EmailToken, User } from '../entities';
import { ApiErrors, NotMeDto } from '../common/api-docs';

/** US-25: the "This wasn't me" link in every security alert. */
@ApiTags('Security')
@Controller('security')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class SecurityController {
  constructor(
    @InjectRepository(EmailToken) private readonly tokens: Repository<EmailToken>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly sessions: SessionsService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('not-me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "US-25: 'This wasn't me'. Signs the account out everywhere and tells IT" })
  @ApiErrors('LINK_INVALID')
  @ApiResponse({ status: 200, type: NotMeDto })
  async notMe(@Body() dto: TokenDto, @Req() req: Request) {
    const row = await this.tokens.findOne({ where: { tokenHash: sha256(dto.token), purpose: 'not_me' } });
    if (!row || !row.userId || row.expiresAt.getTime() < Date.now()) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'LINK_INVALID', 'This link is not valid or has expired. Contact IT directly.');
    }
    const claimed = await this.tokens.update({ id: row.id, used: false }, { used: true });
    if (!claimed.affected) return { ok: true, ended: 0 }; // already reported: same outcome
    const user = await this.users.findOneByOrFail({ id: row.userId });
    const ip = clientIp(req);
    const ended = await this.sessions.endAll(user.id);
    await this.audit.log('security.not_me', { userId: user.id, ip, detail: { sessionsEnded: ended } });
    await this.mail.send({
      kind: 'it_alert',
      to: this.config.itAlertEmail,
      subject: 'Gatehouse: staff member reported activity that was not them',
      text: `${user.email} used "This wasn't me" on ${new Date().toUTCString()} from IP ${ip ?? 'unknown'}.\nAll their sessions were ended (${ended}). Please contact them and review the audit log.`,
    });
    return { ok: true, ended, next: 'Change your master password and contact IT.' };
  }
}
