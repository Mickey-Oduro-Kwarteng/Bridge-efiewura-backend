import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import * as nodemailer from 'nodemailer';
import { MoreThan, Repository } from 'typeorm';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { MailSend, MailKind } from '../entities';
import { maskEmail, sha256 } from './util';

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  kind: MailKind;
}

/**
 * Sends email. Locally there is no real email service (follow-up), so mail goes to
 * Mailpit over SMTP when SMTP_HOST is set, or to .eml files in var/inbox otherwise.
 *
 * O1: `send` never throws. Mail goes out after the change it reports has been saved,
 * so a mail failure must not turn a saved change into an error for the user.
 * Failures are logged (without the body, which can hold one-time links).
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: nodemailer.Transporter;
  /** Copies for the dev inbox and tests only (DEV_INBOX=true or NODE_ENV=test). */
  readonly sent: Omit<OutgoingMail, 'kind'>[] = [];

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @InjectRepository(MailSend) private readonly log: Repository<MailSend>,
  ) {
    this.transport = config.smtpHost
      ? nodemailer.createTransport({ host: config.smtpHost, port: config.smtpPort, secure: false, connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000 })
      : nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
  }

  /** Returns true when the mail was handed to the transport. Never throws. */
  async send(mail: OutgoingMail): Promise<boolean> {
    const { kind, ...message } = mail;
    try {
      if (this.config.devInbox || this.config.env === 'test') {
        this.sent.push(message);
        if (this.sent.length > 200) this.sent.shift();
      }
      const info = await this.transport.sendMail({ from: this.config.mailFrom, ...message });
      if (!this.config.smtpHost && this.config.env !== 'test') {
        await mkdir(this.config.inboxDir, { recursive: true });
        const file = join(this.config.inboxDir, `${Date.now()}-${mail.subject.replace(/\W+/g, '-').toLowerCase()}.eml`);
        await writeFile(file, (info as unknown as { message: Buffer }).message);
      }
      await this.log.insert({ recipientHash: sha256(mail.to.toLowerCase()), kind });
      this.logger.log({ msg: 'mail sent', kind, to: maskEmail(mail.to) });
      return true;
    } catch (err) {
      this.logger.error({ msg: 'mail failed', kind, to: maskEmail(mail.to), err: (err as Error).message });
      return false;
    }
  }

  /** How many mails of this kind went to this address since `since` (S5 cooldown). */
  countSince(to: string, kind: MailKind, since: Date): Promise<number> {
    return this.log.count({ where: { recipientHash: sha256(to.toLowerCase()), kind, createdAt: MoreThan(since) } });
  }
}
