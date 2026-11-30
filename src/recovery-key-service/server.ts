/**
 * Recovery-key service (SR-12, GH-16): a separate process that holds the company recovery
 * PRIVATE key. The main API never has it, and no admin endpoint can reach it directly.
 *
 * It does exactly one thing: take a vault key that was encrypted to the company key at
 * sign-up (wrappedKeyCompany) and re-encrypt it to a one-off public key made in the staff
 * member's browser. The vault key is never returned or logged in readable form.
 *
 * Run it on an internal network only, reachable from the API and nothing else.
 * The API authenticates with a shared bearer token (RECOVERY_SERVICE_TOKEN).
 */
import { constants, createPrivateKey, createPublicKey, KeyObject, privateDecrypt, publicEncrypt, timingSafeEqual, createHash } from 'crypto';
import { createServer, IncomingMessage, Server, ServerResponse } from 'http';

export interface RecoveryKeyServiceOptions {
  privateKeyPem: string;
  serviceToken: string;
  /**
   * Most rewraps allowed in any rolling hour (default 10). Full recoveries are rare, so a burst means
   * something is wrong (for example a compromised API asking for many vault keys). Beyond it: 429.
   */
  maxRewrapsPerHour?: number;
  log?: (entry: Record<string, unknown>) => void;
}

const MAX_BODY = 16 * 1024;
const VAULT_KEY_BYTES = 32;

function oaepEncrypt(key: KeyObject, data: Buffer) {
  return publicEncrypt({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, data);
}

function oaepDecrypt(key: KeyObject, data: Buffer) {
  return privateDecrypt({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, data);
}

/** Checks a base64 SPKI RSA public key of at least 2048 bits. */
export function parseRecipientKey(spkiB64: string): KeyObject {
  const key = createPublicKey({ key: Buffer.from(spkiB64, 'base64'), format: 'der', type: 'spki' });
  if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
    throw new Error('recipient key must be RSA, 2048 bits or more');
  }
  return key;
}

export function createRecoveryKeyServer(opts: RecoveryKeyServiceOptions): Server {
  const privateKey = createPrivateKey(opts.privateKeyPem);
  const publicKeyPem = createPublicKey(privateKey).export({ type: 'spki', format: 'pem' }).toString();
  const expected = createHash('sha256').update(opts.serviceToken).digest();
  const maxPerHour = opts.maxRewrapsPerHour ?? 10;
  const recent: number[] = [];
  const log = opts.log ?? ((e) => console.log(JSON.stringify({ service: 'recovery-key-service', time: new Date().toISOString(), ...e })));

  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  const authorised = (req: IncomingMessage) => {
    const header = req.headers.authorization ?? '';
    const given = createHash('sha256').update(header.replace(/^Bearer /, '')).digest();
    return header.startsWith('Bearer ') && timingSafeEqual(given, expected);
  };

  return createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') return send(res, 200, { status: 'ok' });
    if (req.method === 'GET' && req.url === '/public-key') return send(res, 200, { publicKeyPem });
    if (req.method !== 'POST' || req.url !== '/rewrap') return send(res, 404, { error: 'not found' });
    if (!authorised(req)) {
      log({ msg: 'rewrap refused', reason: 'bad token', ip: req.socket.remoteAddress });
      return send(res, 401, { error: 'unauthorised' });
    }

    const now = Date.now();
    while (recent.length && now - recent[0] > 3600_000) recent.shift();
    if (recent.length >= maxPerHour) {
      log({ msg: 'rewrap refused', reason: 'hourly limit reached', limit: maxPerHour, level: 'alert' });
      return send(res, 429, { error: 'too many rewraps this hour' });
    }

    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) req.destroy();
      else chunks.push(c);
    });
    req.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { wrappedKeyCompany?: string; recipientPublicKey?: string; requestId?: string };
        if (typeof body.wrappedKeyCompany !== 'string' || typeof body.recipientPublicKey !== 'string') throw new Error('missing fields');
        const recipient = parseRecipientKey(body.recipientPublicKey);
        const vaultKey = oaepDecrypt(privateKey, Buffer.from(body.wrappedKeyCompany, 'base64'));
        try {
          if (vaultKey.length !== VAULT_KEY_BYTES) throw new Error('unexpected key length');
          const rewrapped = oaepEncrypt(recipient, vaultKey).toString('base64');
          recent.push(Date.now());
          log({ msg: 'rewrap', requestId: body.requestId ?? null, inLastHour: recent.length });
          send(res, 200, { rewrappedKey: rewrapped });
        } finally {
          vaultKey.fill(0);
        }
      } catch (err) {
        log({ msg: 'rewrap failed', error: (err as Error).message });
        send(res, 400, { error: 'could not rewrap' });
      }
    });
  });
}
