import { Inject, Injectable, Logger } from '@nestjs/common';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import * as nodemailer from 'nodemailer';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { maskEmail } from './util';

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends email. Locally there is no real email service (follow-up), so mail goes to
 * Mailpit over SMTP when SMTP_HOST is set, or to .eml files in var/inbox otherwise.
 * Logs never include the body, because bodies carry one-time links.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: nodemailer.Transporter;
  /** Kept for tests and the dev inbox endpoint. */
  readonly sent: OutgoingMail[] = [];

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.transport = config.smtpHost
      ? nodemailer.createTransport({ host: config.smtpHost, port: config.smtpPort, secure: false })
      : nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
  }

  async send(mail: OutgoingMail) {
    if (this.config.env !== 'production') {
      this.sent.push(mail);
      if (this.sent.length > 200) this.sent.shift();
    }
    const info = await this.transport.sendMail({ from: this.config.mailFrom, ...mail });
    if (!this.config.smtpHost && this.config.env !== 'test') {
      await mkdir(this.config.inboxDir, { recursive: true });
      const file = join(this.config.inboxDir, `${Date.now()}-${mail.subject.replace(/\W+/g, '-').toLowerCase()}.eml`);
      await writeFile(file, (info as unknown as { message: Buffer }).message);
    }
    this.logger.log(`Mail "${mail.subject}" sent to ${maskEmail(mail.to)}`);
  }
}
