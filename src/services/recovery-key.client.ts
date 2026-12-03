import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { AppError } from '../common/errors';

/** Talks to the separate recovery-key service (GH-16). The API never holds the private key. */
@Injectable()
export class RecoveryKeyClient {
  private readonly logger = new Logger(RecoveryKeyClient.name);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  get available() {
    return !!(this.config.recoveryService.url && this.config.recoveryService.token && this.config.recoveryPublicKeyPem);
  }

  async rewrap(wrappedKeyCompany: string, recipientPublicKey: string, requestId: string): Promise<string> {
    const { url, token } = this.config.recoveryService;
    if (!url || !token) throw unavailable();
    try {
      const res = await fetch(`${url.replace(/\/$/, '')}/rewrap`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ wrappedKeyCompany, recipientPublicKey, requestId }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`recovery-key service answered ${res.status}`);
      const body = (await res.json()) as { rewrappedKey?: string };
      if (!body.rewrappedKey) throw new Error('no rewrappedKey in answer');
      return body.rewrappedKey;
    } catch (err) {
      this.logger.error({ msg: 'rewrap failed', requestId, err: (err as Error).message });
      throw unavailable();
    }
  }
}

const unavailable = () =>
  new AppError(HttpStatus.SERVICE_UNAVAILABLE, 'RECOVERY_SERVICE_UNAVAILABLE', 'The recovery service is not available. Try again later or contact IT.');
