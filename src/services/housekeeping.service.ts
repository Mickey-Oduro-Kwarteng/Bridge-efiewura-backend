import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { EmailToken, TRASH_DAYS, VaultItem } from '../models';
import { SessionsService } from './sessions.service';
import { OtpService } from './otp.service';

/** Clears expired sessions, emailed codes and email links every 10 minutes. */
@Injectable()
export class Housekeeping implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Housekeeping');
  private timer?: NodeJS.Timeout;
  constructor(
    private readonly sessions: SessionsService,
    private readonly otp: OtpService,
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
    await this.otp.purgeOld();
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
