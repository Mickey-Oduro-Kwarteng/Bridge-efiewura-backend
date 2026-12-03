/** GH-10: unit tests that need no database: crypto round trips, password proofs, lockout, mail, settings, recovery-key checks. */
import { generateKeyPairSync, randomBytes } from 'crypto';
import { LockoutService } from '../src/services/lockout.service';
import { MailService } from '../src/services/mail.service';
import { PasswordService } from '../src/services/password.service';
import { SettingsService } from '../src/services/settings.service';
import { loadConfig } from '../src/config/app-config';
import { parseRecipientKey } from '../src/recovery-key-service/server';
import { deriveMasterKey, open, passwordMaterial, seal } from './helpers/client-crypto';

const config = (env: Record<string, string> = {}) =>
  loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://x', SERVER_SECRET: 's'.repeat(40), ...env });

describe('browser crypto reference (SR-03, SR-04)', () => {
  it('derives the same master key from the same password and salt, and a different one otherwise', async () => {
    const salt = randomBytes(16).toString('base64');
    const a = await deriveMasterKey('correct horse battery staple', salt);
    expect(a.equals(await deriveMasterKey('correct horse battery staple', salt))).toBe(true);
    expect(a.equals(await deriveMasterKey('correct horse battery stapler', salt))).toBe(false);
    expect(a.equals(await deriveMasterKey('correct horse battery staple', randomBytes(16).toString('base64')))).toBe(false);
  });

  it('keeps the proof sent to the server separate from the key that wraps the vault', async () => {
    const m = await passwordMaterial('correct horse battery staple');
    expect(Buffer.from(m.authProof, 'base64').equals(m.wrapKey)).toBe(false);
  });

  it('round-trips an item, and refuses a wrong key or a changed byte', () => {
    const key = randomBytes(32);
    const env = seal(key, '{"site":"Bank","password":"s3cret"}');
    expect(env).not.toContain('s3cret');
    expect(open(key, env).toString()).toBe('{"site":"Bank","password":"s3cret"}');
    expect(() => open(randomBytes(32), env)).toThrow();
    const [v, iv, ct] = env.split('.');
    const flipped = Buffer.from(ct, 'base64url');
    flipped[0] ^= 1;
    expect(() => open(key, [v, iv, flipped.toString('base64url')].join('.'))).toThrow();
  });

  it('uses a fresh IV every time', () => {
    const key = randomBytes(32);
    expect(seal(key, 'same')).not.toBe(seal(key, 'same'));
  });
});

describe('PasswordService', () => {
  const svc = new PasswordService(config());

  it('verifies the right proof and rejects a wrong one', async () => {
    const proof = randomBytes(32).toString('base64');
    const hash = await svc.hashProof(proof);
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(await svc.verifyProof(hash, proof)).toBe(true);
    expect(await svc.verifyProof(hash, randomBytes(32).toString('base64'))).toBe(false);
  });

  it('never accepts anything for an unknown email (no hash)', async () => {
    expect(await svc.verifyProof(null, randomBytes(32).toString('base64'))).toBe(false);
  });

  it('gives each unknown email a stable fake salt', () => {
    expect(svc.fakeSalt('a@thebridge.com')).toBe(svc.fakeSalt('a@thebridge.com'));
    expect(svc.fakeSalt('a@thebridge.com')).not.toBe(svc.fakeSalt('b@thebridge.com'));
  });

  it('refuses proofs that are not 32 bytes, and weakened Argon2id settings', () => {
    expect(() => svc.hashProof('c2hvcnQ=')).toThrow(/32 bytes/);
    expect(() => svc.assertKdfParams({ algorithm: 'argon2id', memoryKiB: 1024, iterations: 3, parallelism: 1 })).toThrow();
    expect(() => svc.assertKdfParams({ algorithm: 'argon2id', memoryKiB: 65536, iterations: 1, parallelism: 1 })).toThrow();
    expect(svc.assertKdfParams({ algorithm: 'argon2id', memoryKiB: 131072, iterations: 4, parallelism: 2 })).toEqual({ algorithm: 'argon2id', memoryKiB: 131072, iterations: 4, parallelism: 2 });
  });
});

describe('LockoutService (unknown emails, no database)', () => {
  const settings = { current: async () => ({ lockoutMaxAttempts: 5, lockoutMinutes: 15 }) } as unknown as SettingsService;
  const audit = { log: async () => undefined } as never;
  const svc = new LockoutService({} as never, config(), audit, settings);

  it('locks an unknown email after 5 failures, exactly like a real account', async () => {
    const email = 'ghost@thebridge.com';
    for (let i = 1; i <= 4; i++) {
      const t = await svc.reserve('signin', null, email);
      expect(await svc.failed(t, null, email, null)).toBeNull();
    }
    const fifth = await svc.reserve('signin', null, email);
    const until = await svc.failed(fifth, null, email, null);
    expect(until!.getTime() - Date.now()).toBeGreaterThan(14 * 60_000);
    await expect(svc.reserve('signin', null, email)).rejects.toMatchObject({ response: { code: 'ACCOUNT_LOCKED' } });
  });

  it('keeps sign-in and recovery counters apart', async () => {
    const email = 'apart@thebridge.com';
    for (let i = 0; i < 5; i++) await svc.failed(await svc.reserve('signin', null, email), null, email, null);
    await expect(svc.reserve('recovery', null, email)).resolves.toMatchObject({ kind: 'recovery', attempt: 1 });
  });
});

describe('MailService', () => {
  const log = { insert: jest.fn(async () => undefined), count: jest.fn(async () => 0) };
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('sends through Resend when RESEND_API_KEY is set (GH-17)', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    global.fetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response('{"id":"x"}', { status: 200 });
    }) as typeof fetch;
    const mail = new MailService(config({ RESEND_API_KEY: 're_test_key' }), log as never);
    expect(await mail.send({ kind: 'security_alert', to: 'a@thebridge.com', subject: 'Hi', text: 'Body' })).toBe(true);
    expect(calls[0].url).toBe('https://api.resend.com/emails');
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe('Bearer re_test_key');
    expect(JSON.parse(calls[0].init.body as string)).toMatchObject({ to: ['a@thebridge.com'], subject: 'Hi', text: 'Body' });
  });

  it('never throws when the provider fails (O1)', async () => {
    global.fetch = (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch;
    const mail = new MailService(config({ RESEND_API_KEY: 're_test_key' }), log as never);
    await expect(mail.send({ kind: 'security_alert', to: 'a@thebridge.com', subject: 'Hi', text: 'Body' })).resolves.toBe(false);
  });
});

describe('SettingsService', () => {
  it('uses environment defaults and lets saved values override them', async () => {
    const rows = [{ key: 'lockoutMaxAttempts', value: 7 }];
    const repo = { find: async () => rows, save: async (r: { key: string; value: unknown }) => rows.push(r as never) };
    const svc = new SettingsService(repo as never, config());
    const s = await svc.current();
    expect(s.lockoutMaxAttempts).toBe(7);
    expect(s.idleTimeoutMinutes).toBe(10);
    expect(s.allowedEmailDomains).toEqual(['thebridge.com']);
  });
});

describe('recovery-key service input checks (GH-16)', () => {
  it('accepts RSA 2048+ and refuses small RSA or other key types', () => {
    const der = (k: ReturnType<typeof generateKeyPairSync>['publicKey']) => k.export({ type: 'spki', format: 'der' }).toString('base64');
    expect(() => parseRecipientKey(der(generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey))).not.toThrow();
    expect(() => parseRecipientKey(der(generateKeyPairSync('rsa', { modulusLength: 1024 }).publicKey))).toThrow(/2048/);
    expect(() => parseRecipientKey(der(generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey))).toThrow();
  });
});
