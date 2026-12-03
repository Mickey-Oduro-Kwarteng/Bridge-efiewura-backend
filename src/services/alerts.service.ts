import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { EmailToken, User } from '../models';
import { MailService } from './mail.service';
import { minutesFromNow, randomToken, sha256 } from '../common/util';

export type AlertKind = 'password_changed' | 'recovery_completed' | 'recovery_requested';

const SUBJECTS: Record<AlertKind, string> = {
  password_changed: 'Your Bridge Gatehouse master password was changed',
  recovery_completed: 'Your Bridge Gatehouse account was recovered',
  recovery_requested: 'A recovery of your Bridge Gatehouse account was requested',
};

const NOT_ME_DAYS = 7;

/**
 * SR-13 / US-25: security alerts. Every alert carries a one-time "This wasn't me" link
 * (valid 7 days) that signs the account out everywhere and tells IT.
 * Recovery alerts are also copied to IT.
 */
@Injectable()
export class AlertsService {
  constructor(
    @InjectRepository(EmailToken) private readonly tokens: Repository<EmailToken>,
    private readonly mail: MailService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** A one-time "This wasn't me" link for this person, valid 7 days. Also used in sign-in code emails. */
  async notMeLink(user: Pick<User, 'id' | 'email'>): Promise<string> {
    const token = randomToken();
    await this.tokens.insert({
      tokenHash: sha256(token),
      userId: user.id,
      email: user.email,
      purpose: 'not_me',
      expiresAt: minutesFromNow(NOT_ME_DAYS * 24 * 60),
    });
    return `${this.config.origins[0]}/security/not-me?token=${token}`;
  }

  async send(user: Pick<User, 'id' | 'email' | 'name'>, kind: AlertKind, ctx: { ip: string | null; extra?: string }) {
    const link = await this.notMeLink(user);
    const when = new Date().toUTCString();
    const lines = [
      `Hi ${user.name},`,
      '',
      `${SUBJECTS[kind]}.`,
      `When: ${when}`,
      `From IP: ${ctx.ip ?? 'unknown'}`,
      ...(ctx.extra ? ['', ctx.extra] : []),
      '',
      'If this was you, you can ignore this email.',
      `If this wasn't you, press "This wasn't me" straight away. It signs you out everywhere and tells IT:`,
      link,
      `(The link works once and expires in ${NOT_ME_DAYS} days.)`,
    ];
    await this.mail.send({ kind: 'security_alert', to: user.email, subject: SUBJECTS[kind], text: lines.join('\n') });

    if (kind === 'recovery_completed' || kind === 'recovery_requested') {
      await this.mail.send({
        kind: 'it_alert',
        to: this.config.itAlertEmail,
        subject: `Gatehouse: ${SUBJECTS[kind].replace('your', 'an')}`,
        text: `${SUBJECTS[kind]} for ${user.email} on ${when} from IP ${ctx.ip ?? 'unknown'}.${ctx.extra ? `\n${ctx.extra}` : ''}`,
      });
    }
  }
}
