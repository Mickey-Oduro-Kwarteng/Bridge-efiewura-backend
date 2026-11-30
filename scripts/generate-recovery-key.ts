// Makes the company recovery key pair (SR-12). Run once, on a trusted machine:
//   npm run recovery-key:generate -- ./secrets
// Writes recovery-private.pem (give ONLY to the recovery-key service; keep an offline backup)
// and recovery-public.pem (goes in the API's RECOVERY_PUBLIC_KEY_PEM, served to browsers by /config).
import { generateKeyPairSync } from 'crypto';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

const dir = process.argv[2] ?? './secrets';
if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
const priv = join(dir, 'recovery-private.pem');
if (existsSync(priv)) throw new Error(`${priv} already exists. Refusing to overwrite a recovery key.`);
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 3072,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
writeFileSync(priv, privateKey, { mode: 0o600 });
writeFileSync(join(dir, 'recovery-public.pem'), publicKey);
console.log(`Wrote ${priv} and ${join(dir, 'recovery-public.pem')}. Back up the private key offline now.`);
