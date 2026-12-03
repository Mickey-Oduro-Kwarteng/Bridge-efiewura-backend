import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppError } from '../common/errors';
import { RequestContext } from '../common/request-context';
import { sha256 } from '../common/util';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { EmailToken, User } from '../models';
import { AuditService } from './audit.service';
import { MailService } from './mail.service';
import { SessionsService } from './sessions.service';

/** US-25: the "This wasn't me" link in every security alert. */
@Injectable()
export class SecurityService {
  constructor(
    @InjectRepository(EmailToken) private readonly tokens: Repository<EmailToken>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly sessions: SessionsService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * Signs the account out everywhere and tells IT. Returns how many sessions ended,
   * or null when the link was already used (same outcome, nothing more to do).
   */
  async notMe(token: string, ctx: RequestContext): Promise<number | null> {
    const row = await this.tokens.findOne({ where: { tokenHash: sha256(token), purpose: 'not_me' } });
    if (!row || !row.userId || row.expiresAt.getTime() < Date.now()) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'LINK_INVALID', 'This link is not valid or has expired. Contact IT directly.');
    }
    const claimed = await this.tokens.update({ id: row.id, used: false }, { used: true });
    if (!claimed.affected) return null;
    const user = await this.users.findOneByOrFail({ id: row.userId });
    const ended = await this.sessions.endAll(user.id);
    await this.audit.log('security.not_me', { userId: user.id, ip: ctx.ip, detail: { sessionsEnded: ended } });
    await this.mail.send({
      kind: 'it_alert',
      to: this.config.itAlertEmail,
      subject: 'Gatehouse: staff member reported activity that was not them',
      text: `${user.email} used "This wasn't me" on ${new Date().toUTCString()} from IP ${ctx.ip ?? 'unknown'}.\nAll their sessions were ended (${ended}). Please contact them and review the audit log.`,
    });
    return ended;
  }
}
