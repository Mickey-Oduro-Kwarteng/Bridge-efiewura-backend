// Start the recovery-key service: node dist/recovery-key-service/main.js
// Env: RECOVERY_PRIVATE_KEY_PEM (or RECOVERY_PRIVATE_KEY_FILE), RECOVERY_SERVICE_TOKEN, RECOVERY_SERVICE_PORT (default 4100),
//      RECOVERY_MAX_REWRAPS_PER_HOUR (default 10)
import { readFileSync } from 'fs';
import { loadDotEnv } from '../config/dotenv';
import { createRecoveryKeyServer } from './server';

loadDotEnv();
const pem = process.env.RECOVERY_PRIVATE_KEY_FILE
  ? readFileSync(process.env.RECOVERY_PRIVATE_KEY_FILE, 'utf8')
  : (process.env.RECOVERY_PRIVATE_KEY_PEM ?? '').replace(/\\n/g, '\n');
const token = process.env.RECOVERY_SERVICE_TOKEN ?? '';
if (!pem.includes('PRIVATE KEY')) throw new Error('Set RECOVERY_PRIVATE_KEY_FILE or RECOVERY_PRIVATE_KEY_PEM');
if (token.length < 32) throw new Error('RECOVERY_SERVICE_TOKEN must be at least 32 characters');

const port = Number(process.env.RECOVERY_SERVICE_PORT ?? 4100);
// Bind to the internal interface only (default: localhost). Never expose this port publicly.
const host = process.env.RECOVERY_SERVICE_HOST ?? '127.0.0.1';
createRecoveryKeyServer({
  privateKeyPem: pem,
  serviceToken: token,
  maxRewrapsPerHour: Number(process.env.RECOVERY_MAX_REWRAPS_PER_HOUR ?? 10),
}).listen(port, host, () => {
  console.log(JSON.stringify({ service: 'recovery-key-service', msg: 'started', host, port }));
});
