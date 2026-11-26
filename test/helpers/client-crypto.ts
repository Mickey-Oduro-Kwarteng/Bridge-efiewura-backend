/**
 * Reference for what the BROWSER does (SR-03, SR-04, SR-10). The frontend implements the
 * same steps with Web Crypto + an Argon2id library. The server only ever sees the outputs.
 *
 *   masterKey   = Argon2id(password, salt, kdfParams)            32 bytes
 *   authProof   = HKDF-SHA256(masterKey, info "gatehouse-auth")   -> sent to the server
 *   pwWrapKey   = HKDF-SHA256(masterKey, info "gatehouse-wrap")   -> never leaves the browser
 *   vaultKey    = 32 random bytes (made once at sign-up)
 *   wrappedKeyPw      = AES-256-GCM(pwWrapKey, vaultKey)
 *   wrappedKeyPasskey = AES-256-GCM(HKDF(passkey PRF output), vaultKey)
 *   item.encryptedData = AES-256-GCM(vaultKey, JSON of {site, url, username, password, notes})
 *
 * Envelope format: "v1.<iv base64url>.<ciphertext+tag base64url>"
 */
import * as argon2 from 'argon2';
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'crypto';

export const KDF = { algorithm: 'argon2id' as const, memoryKiB: 65536, iterations: 3, parallelism: 1 };

export async function deriveMasterKey(password: string, saltB64: string, kdf = KDF): Promise<Buffer> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    raw: true,
    salt: Buffer.from(saltB64, 'base64'),
    memoryCost: kdf.memoryKiB,
    timeCost: kdf.iterations,
    parallelism: kdf.parallelism,
    hashLength: 32,
  });
}

const hkdf = (key: Buffer, info: string) => Buffer.from(hkdfSync('sha256', key, Buffer.alloc(0), info, 32));

export async function passwordMaterial(password: string, saltB64 = randomBytes(16).toString('base64')) {
  const masterKey = await deriveMasterKey(password, saltB64);
  return {
    salt: saltB64,
    kdfParams: KDF,
    authProof: hkdf(masterKey, 'gatehouse-auth').toString('base64'),
    wrapKey: hkdf(masterKey, 'gatehouse-wrap'),
  };
}

export function seal(key: Buffer, plaintext: Buffer | string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plaintext), c.final(), c.getAuthTag()]);
  return `v1.${iv.toString('base64url')}.${ct.toString('base64url')}`;
}

export function open(key: Buffer, envelope: string): Buffer {
  const [v, ivB64, ctB64] = envelope.split('.');
  if (v !== 'v1') throw new Error('unknown envelope');
  const iv = Buffer.from(ivB64, 'base64url');
  const data = Buffer.from(ctB64, 'base64url');
  const d = createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(data.subarray(data.length - 16));
  return Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]);
}

/** Stand-in for the WebAuthn PRF output a real passkey gives the browser. */
export const prfKey = () => hkdf(randomBytes(32), 'gatehouse-passkey-wrap');
