/**
 * End-to-end tests against a real PostgreSQL database (DATABASE_URL_TEST).
 * They walk the day-3 demo: sign-up, two-step sign-in, lockout, vault, Face ID recovery, admin.
 */
import { INestApplication } from '@nestjs/common';
import { randomBytes } from 'crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createApp } from '../src/bootstrap';
import { MailService } from '../src/common/mail.service';
import { loadConfig } from '../src/config/app-config';
import { open, passwordMaterial, prfKey, seal } from './helpers/client-crypto';
import { SoftAuthenticator } from './helpers/soft-authenticator';

const DB = process.env.DATABASE_URL_TEST ?? 'postgresql://gatehouse:gatehouse@localhost:5432/gatehouse_test';
const ORIGIN = 'http://localhost:5173';

let app: INestApplication;
let db: DataSource;
let mail: MailService;

type Agent = ReturnType<typeof request.agent>;
interface Staff {
  email: string;
  password: string;
  agent: Agent;
  csrf: string;
  vaultKey: Buffer;
  device: SoftAuthenticator;
  devicePrf: Buffer;
}

const api = (p: string) => `/api/v1${p}`;
const uniqueEmail = (n: string) => `${n}.${randomBytes(4).toString('hex')}@thebridge.com`;

function lastLinkToken(to: string): string {
  const m = [...mail.sent].reverse().find((x) => x.to === to && /token=/.test(x.text));
  if (!m) throw new Error(`no link mail for ${to}`);
  return m.text.match(/token=([A-Za-z0-9_-]+)/)![1];
}

async function signUp(name: string, password = 'correct horse battery staple'): Promise<Staff> {
  const email = uniqueEmail(name.toLowerCase());
  const agent = request.agent(app.getHttpServer());
  await agent.post(api('/signup/start')).send({ email, name }).expect(202);
  const token = lastLinkToken(email);
  await agent.post(api('/signup/verify')).send({ token }).expect(200);

  const vaultKey = randomBytes(32);
  const pw = await passwordMaterial(password);
  const done = await agent
    .post(api('/signup/complete'))
    .send({ token, salt: pw.salt, kdfParams: pw.kdfParams, authProof: pw.authProof, wrappedKeyPw: seal(pw.wrapKey, vaultKey) })
    .expect(201);

  const device = new SoftAuthenticator('localhost', ORIGIN);
  const devicePrf = prfKey();
  const opts = await agent.post(api('/passkeys/register/options')).set('x-csrf-token', done.body.csrfToken).send({ deviceName: `${name}'s iPhone` }).expect(200);
  const reg = await agent
    .post(api('/passkeys/register/verify'))
    .set('x-csrf-token', done.body.csrfToken)
    .send({ response: device.register(opts.body), deviceName: `${name}'s iPhone`, wrappedKeyPasskey: seal(devicePrf, vaultKey) })
    .expect(201);
  return { email, password, agent, csrf: reg.body.csrfToken, vaultKey, device, devicePrf };
}

/** Full two-step sign-in in a fresh browser. Returns the agent and the vault key it unlocked. */
async function signIn(s: Pick<Staff, 'email' | 'password' | 'device'>) {
  const agent = request.agent(app.getHttpServer());
  const pre = await agent.post(api('/auth/prelogin')).send({ email: s.email }).expect(200);
  const pw = await passwordMaterial(s.password, pre.body.salt);
  const step1 = await agent.post(api('/auth/password')).send({ email: s.email, authProof: pw.authProof }).expect(200);
  const opts = await agent.post(api('/auth/passkey/options')).set('x-csrf-token', step1.body.csrfToken).expect(200);
  const step2 = await agent.post(api('/auth/passkey')).set('x-csrf-token', step1.body.csrfToken).send({ response: s.device.assert(opts.body) }).expect(200);
  const vaultKey = open(pw.wrapKey, step2.body.vault.wrappedKeyPw);
  return { agent, csrf: step2.body.csrfToken as string, vaultKey, body: step2.body };
}

async function makeAdmin(email: string) {
  await db.query(`UPDATE "user" SET role = 'admin' WHERE email = $1`, [email]);
}

beforeAll(async () => {
  const setup = new DataSource({ type: 'postgres', url: DB });
  await setup.initialize();
  await setup.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await setup.destroy();

  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: DB,
    SERVER_SECRET: 'test-secret-test-secret-test-secret-123',
    ALLOWED_EMAIL_DOMAINS: 'thebridge.com',
    WEB_ORIGIN: ORIGIN,
    RP_ID: 'localhost',
    VAULT_MAX_ITEMS: '25',
  });
  app = await createApp(config);
  await app.init();
  db = app.get(DataSource);
  mail = app.get(MailService);
});

afterAll(async () => {
  await app?.close();
});

describe('Sign-up (M1)', () => {
  it('refuses a personal email (SR-01, demo 1)', async () => {
    const res = await request(app.getHttpServer()).post(api('/signup/start')).send({ email: 'someone@gmail.com', name: 'X' }).expect(400);
    expect(res.body.code).toBe('EMAIL_DOMAIN');
  });

  it('answers the same whether or not the email already has an account (US-01)', async () => {
    const s = await signUp('Kofi');
    const fresh = await request(app.getHttpServer()).post(api('/signup/start')).send({ email: uniqueEmail('new'), name: 'N' }).expect(202);
    const existing = await request(app.getHttpServer()).post(api('/signup/start')).send({ email: s.email, name: 'Kofi' }).expect(202);
    expect(existing.body).toEqual(fresh.body);
  });

  it('makes a link that works once and expires after 15 minutes (US-02)', async () => {
    const email = uniqueEmail('link');
    await request(app.getHttpServer()).post(api('/signup/start')).send({ email, name: 'L' }).expect(202);
    const token = lastLinkToken(email);
    const pw = await passwordMaterial('another long password');
    const body = { token, salt: pw.salt, kdfParams: pw.kdfParams, authProof: pw.authProof, wrappedKeyPw: seal(pw.wrapKey, randomBytes(32)) };
    await request(app.getHttpServer()).post(api('/signup/complete')).send(body).expect(201);
    const again = await request(app.getHttpServer()).post(api('/signup/complete')).send(body).expect(400);
    expect(again.body.code).toBe('LINK_INVALID');

    const email2 = uniqueEmail('late');
    await request(app.getHttpServer()).post(api('/signup/start')).send({ email: email2, name: 'L' }).expect(202);
    await db.query(`UPDATE email_token SET expires_at = now() - interval '1 minute' WHERE email = $1`, [email2]);
    const expired = await request(app.getHttpServer()).post(api('/signup/verify')).send({ token: lastLinkToken(email2) }).expect(410);
    expect(expired.body.code).toBe('LINK_EXPIRED');
  });

  it('refuses weakened Argon2id settings', async () => {
    const email = uniqueEmail('weak');
    await request(app.getHttpServer()).post(api('/signup/start')).send({ email, name: 'W' }).expect(202);
    const pw = await passwordMaterial('another long password');
    const res = await request(app.getHttpServer())
      .post(api('/signup/complete'))
      .send({ token: lastLinkToken(email), salt: pw.salt, kdfParams: { ...pw.kdfParams, memoryKiB: 1024 }, authProof: pw.authProof, wrappedKeyPw: seal(pw.wrapKey, randomBytes(32)) })
      .expect(400);
    expect(res.body.code).toBe('KDF_PARAMS');
  });

  it('keeps the account unusable until Face ID is registered (US-04)', async () => {
    const email = uniqueEmail('half');
    const agent = request.agent(app.getHttpServer());
    await agent.post(api('/signup/start')).send({ email, name: 'H' }).expect(202);
    const pw = await passwordMaterial('half finished password');
    const done = await agent
      .post(api('/signup/complete'))
      .send({ token: lastLinkToken(email), salt: pw.salt, kdfParams: pw.kdfParams, authProof: pw.authProof, wrappedKeyPw: seal(pw.wrapKey, randomBytes(32)) })
      .expect(201);
    expect(done.body.next).toBe('register_passkey');
    await agent.get(api('/vault/items')).expect(401);
    // and the password alone cannot sign in
    const res = await request(app.getHttpServer()).post(api('/auth/password')).send({ email, authProof: pw.authProof }).expect(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('stores no password, only an Argon2id hash of the proof (SR-03)', async () => {
    const s = await signUp('Esi');
    const [row] = await db.query(`SELECT auth_hash, wrapped_key_pw FROM "user" WHERE email = $1`, [s.email]);
    expect(row.auth_hash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(row)).not.toContain(s.password);
  });
});

describe('Sign-in and sessions (M2)', () => {
  let s: Staff;
  beforeAll(async () => {
    s = await signUp('Ama');
  });

  it('opens nothing with the password alone (SR-02, demo 4)', async () => {
    const agent = request.agent(app.getHttpServer());
    const pre = await agent.post(api('/auth/prelogin')).send({ email: s.email }).expect(200);
    const pw = await passwordMaterial(s.password, pre.body.salt);
    const step1 = await agent.post(api('/auth/password')).send({ email: s.email, authProof: pw.authProof }).expect(200);
    expect(step1.body.next).toBe('passkey');
    const vault = await agent.get(api('/vault/items')).expect(401);
    expect(vault.body.code).toBe('SESSION_STAGE');
    // a password-only session cannot add its own passkey
    await agent.post(api('/passkeys/register/options')).set('x-csrf-token', step1.body.csrfToken).send({ deviceName: 'x' }).expect(401);
  });

  it('completes with Face ID and returns the wrapped vault key that the password opens', async () => {
    const { agent, vaultKey } = await signIn(s);
    expect(vaultKey.equals(s.vaultKey)).toBe(true);
    await agent.get(api('/vault/items')).expect(200);
  });

  it('gives unknown emails a stable fake salt (no account enumeration)', async () => {
    const a = await request(app.getHttpServer()).post(api('/auth/prelogin')).send({ email: 'ghost@thebridge.com' }).expect(200);
    const b = await request(app.getHttpServer()).post(api('/auth/prelogin')).send({ email: 'ghost@thebridge.com' }).expect(200);
    expect(a.body.salt).toEqual(b.body.salt);
    expect(Object.keys(a.body).sort()).toEqual(['kdfParams', 'salt']);
  });

  it('requires the CSRF token on changing requests', async () => {
    const { agent } = await signIn(s);
    const res = await agent.post(api('/vault/items')).send({ encryptedData: 'v1.aaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbb' }).expect(403);
    expect(res.body.code).toBe('CSRF');
  });

  it('sets an HttpOnly, SameSite=Strict session cookie', async () => {
    const res = await request(app.getHttpServer()).post(api('/auth/password')).send({ email: s.email, authProof: (await passwordMaterial(s.password, (await request(app.getHttpServer()).post(api('/auth/prelogin')).send({ email: s.email })).body.salt)).authProof }).expect(200);
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
  });

  it('signs out here, and everywhere (US-08)', async () => {
    const one = await signIn(s);
    const two = await signIn(s);
    await one.agent.post(api('/auth/logout')).set('x-csrf-token', one.csrf).expect(204);
    await one.agent.get(api('/vault/items')).expect(401);
    await two.agent.get(api('/vault/items')).expect(200);

    const three = await signIn(s);
    await two.agent.post(api('/auth/logout-all')).set('x-csrf-token', two.csrf).expect(200);
    await two.agent.get(api('/vault/items')).expect(401);
    await three.agent.get(api('/vault/items')).expect(401);
  });

  it('ends a full session after 10 minutes idle (SR-07)', async () => {
    const one = await signIn(s);
    await db.query(`UPDATE session SET last_seen_at = now() - interval '11 minutes' WHERE user_id = (SELECT id FROM "user" WHERE email = $1)`, [s.email]);
    await one.agent.get(api('/vault/items')).expect(401);
  });
});

describe('Lockout (SR-06, demo 5)', () => {
  it('locks for 15 minutes after five wrong passwords, even for the right one', async () => {
    const s = await signUp('Yaw');
    const wrong = (await passwordMaterial('wrong password!!', randomBytes(16).toString('base64'))).authProof;
    for (let i = 0; i < 4; i++) {
      const r = await request(app.getHttpServer()).post(api('/auth/password')).send({ email: s.email, authProof: wrong }).expect(401);
      expect(r.body.code).toBe('INVALID_CREDENTIALS');
    }
    const fifth = await request(app.getHttpServer()).post(api('/auth/password')).send({ email: s.email, authProof: wrong }).expect(423);
    expect(fifth.body.code).toBe('ACCOUNT_LOCKED');
    const [row] = await db.query(`SELECT locked_until FROM "user" WHERE email = $1`, [s.email]);
    const minutes = (new Date(row.locked_until).getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThanOrEqual(15);

    const pre = await request(app.getHttpServer()).post(api('/auth/prelogin')).send({ email: s.email });
    const right = (await passwordMaterial(s.password, pre.body.salt)).authProof;
    await request(app.getHttpServer()).post(api('/auth/password')).send({ email: s.email, authProof: right }).expect(423);
  });

  it('behaves the same for an email with no account', async () => {
    const email = uniqueEmail('nobody');
    const proof = randomBytes(32).toString('base64');
    for (let i = 0; i < 4; i++) await request(app.getHttpServer()).post(api('/auth/password')).send({ email, authProof: proof }).expect(401);
    const fifth = await request(app.getHttpServer()).post(api('/auth/password')).send({ email, authProof: proof }).expect(423);
    expect(fifth.body.code).toBe('ACCOUNT_LOCKED');
  });

  it('counts failed Face ID checks too', async () => {
    const s = await signUp('Abena');
    const pre = await request(app.getHttpServer()).post(api('/auth/prelogin')).send({ email: s.email });
    const pw = await passwordMaterial(s.password, pre.body.salt);
    let status = 0;
    for (let i = 0; i < 5; i++) {
      const agent = request.agent(app.getHttpServer());
      const step1 = await agent.post(api('/auth/password')).send({ email: s.email, authProof: pw.authProof }).expect(200);
      const opts = await agent.post(api('/auth/passkey/options')).set('x-csrf-token', step1.body.csrfToken).expect(200);
      const r = await agent.post(api('/auth/passkey')).set('x-csrf-token', step1.body.csrfToken).send({ response: s.device.assert(opts.body, { tamper: true }) });
      status = r.status;
      if (i < 4) expect(r.body.code).toBe('PASSKEY_FAILED');
    }
    expect(status).toBe(423);
  });
});

describe('Vault (M3, SR-04/05)', () => {
  let s: Staff;
  let agent: Agent;
  let csrf: string;
  const items = [
    { site: 'Payroll portal', url: 'https://payroll.example', username: 'ama', password: 'P@yroll-Secret-1', notes: '' },
    { site: 'AWS console', url: 'https://aws.amazon.com', username: 'ama.ops', password: 'Aws-Very-Secret-2', notes: 'MFA on phone' },
    { site: 'Mailchimp', url: 'https://mailchimp.com', username: 'marketing', password: 'Chimp-Secret-3', notes: '' },
  ];

  beforeAll(async () => {
    s = await signUp('Efua');
    ({ agent, csrf } = await signIn(s));
  });

  it('saves three passwords and lists them back decryptable (demo 3)', async () => {
    for (const it of items) {
      await agent.post(api('/vault/items')).set('x-csrf-token', csrf).send({ encryptedData: seal(s.vaultKey, JSON.stringify(it)) }).expect(201);
    }
    const list = await agent.get(api('/vault/items')).expect(200);
    expect(list.body.items).toHaveLength(3);
    const decrypted = list.body.items.map((i: { encryptedData: string }) => JSON.parse(open(s.vaultKey, i.encryptedData).toString()));
    // search runs in the browser (US-14)
    expect(decrypted.filter((d: { site: string }) => d.site.toLowerCase().includes('aws'))).toHaveLength(1);
  });

  it('stores only ciphertext: the database never has a readable password (demo 8)', async () => {
    const rows: { encrypted_data: string }[] = await db.query(
      `SELECT v.encrypted_data FROM vault_item v JOIN "user" u ON u.id = v.user_id WHERE u.email = $1`,
      [s.email],
    );
    const dump = JSON.stringify(rows);
    for (const it of items) {
      expect(dump).not.toContain(it.password);
      expect(dump).not.toContain(it.site);
    }
  });

  it('warns instead of overwriting when an item changed elsewhere (US-12)', async () => {
    const list = await agent.get(api('/vault/items')).expect(200);
    const item = list.body.items[0];
    const other = await signIn(s);
    await other.agent.put(api(`/vault/items/${item.id}`)).set('x-csrf-token', other.csrf).send({ encryptedData: seal(s.vaultKey, '{"site":"edited on laptop"}'), revision: item.revision }).expect(200);
    const stale = await agent.put(api(`/vault/items/${item.id}`)).set('x-csrf-token', csrf).send({ encryptedData: seal(s.vaultKey, '{"site":"edited on phone"}'), revision: item.revision }).expect(409);
    expect(stale.body.code).toBe('VAULT_CONFLICT');
    expect(JSON.parse(open(s.vaultKey, stale.body.current.encryptedData).toString()).site).toBe('edited on laptop');
  });

  it('deletes, and other devices see the deletion when they sync', async () => {
    const before = await agent.get(api('/vault/items')).expect(200);
    const victim = before.body.items[2];
    await agent.delete(api(`/vault/items/${victim.id}`)).set('x-csrf-token', csrf).expect(200);
    const after = await agent.get(api('/vault/items')).expect(200);
    expect(after.body.items).toHaveLength(2);
    const changes = await agent.get(api(`/vault/items?since=${before.body.revision}`)).expect(200);
    expect(changes.body.items).toEqual([expect.objectContaining({ id: victim.id, deleted: true, encryptedData: null })]);
    await agent.get(api(`/vault/items/${victim.id}`)).expect(404);
  });

  it("never shows one person's items to another", async () => {
    const list = await agent.get(api('/vault/items')).expect(200);
    const intruder = await signUp('Kwesi');
    await intruder.agent.get(api(`/vault/items/${list.body.items[0].id}`)).expect(404);
    const theirs = await intruder.agent.get(api('/vault/items')).expect(200);
    expect(theirs.body.items).toHaveLength(0);
    await intruder.agent.delete(api(`/vault/items/${list.body.items[0].id}`)).set('x-csrf-token', intruder.csrf).expect(404);
  });
});

describe('Face ID recovery (US-22, SR-10, demo 6)', () => {
  it('resets the password with Face ID and keeps every item', async () => {
    const s = await signUp('Akosua');
    await s.agent.post(api('/vault/items')).set('x-csrf-token', s.csrf).send({ encryptedData: seal(s.vaultKey, '{"site":"Bank","password":"keep-me"}') }).expect(201);
    const elsewhere = await signIn(s);

    const browser = request.agent(app.getHttpServer());
    const opts = await browser.post(api('/recovery/passkey/options')).expect(200);
    expect(opts.body.allowCredentials ?? []).toHaveLength(0);
    const verified = await browser.post(api('/recovery/passkey/verify')).send({ response: s.device.assert(opts.body) }).expect(200);
    expect(verified.body.email).toBe(s.email);

    // the browser opens the backup with the passkey's PRF key, then re-wraps with a new password
    const vaultKey = open(s.devicePrf, verified.body.wrappedKeyPasskey);
    expect(vaultKey.equals(s.vaultKey)).toBe(true);
    const newPassword = 'a brand new master password';
    const pw = await passwordMaterial(newPassword);
    await browser
      .post(api('/recovery/complete'))
      .send({ recoveryToken: verified.body.recoveryToken, salt: pw.salt, kdfParams: pw.kdfParams, authProof: pw.authProof, wrappedKeyPw: seal(pw.wrapKey, vaultKey) })
      .expect(200);

    // old sessions ended, token is single-use
    await elsewhere.agent.get(api('/vault/items')).expect(401);
    await browser
      .post(api('/recovery/complete'))
      .send({ recoveryToken: verified.body.recoveryToken, salt: pw.salt, kdfParams: pw.kdfParams, authProof: pw.authProof, wrappedKeyPw: seal(pw.wrapKey, vaultKey) })
      .expect(410);

    // old password no longer works; new one does, and the items are intact
    const pre = await request(app.getHttpServer()).post(api('/auth/prelogin')).send({ email: s.email });
    const old = await passwordMaterial(s.password, pre.body.salt);
    await request(app.getHttpServer()).post(api('/auth/password')).send({ email: s.email, authProof: old.authProof }).expect(401);
    const back = await signIn({ email: s.email, password: newPassword, device: s.device });
    const list = await back.agent.get(api('/vault/items')).expect(200);
    expect(JSON.parse(open(back.vaultKey, list.body.items[0].encryptedData).toString()).password).toBe('keep-me');

    // SR-13: the staff member and IT are told
    expect(mail.sent.some((m) => m.to === s.email && /was recovered/.test(m.subject) && /this wasn't me/i.test(m.text))).toBe(true);
    expect(mail.sent.some((m) => m.to === 'it@thebridge.com' && m.text.includes(s.email))).toBe(true);
  });

  it('refuses a failed Face ID check', async () => {
    const s = await signUp('Kojo');
    const opts = await request(app.getHttpServer()).post(api('/recovery/passkey/options')).expect(200);
    const res = await request(app.getHttpServer()).post(api('/recovery/passkey/verify')).send({ response: s.device.assert(opts.body, { tamper: true }) }).expect(401);
    expect(res.body.code).toBe('RECOVERY_FAILED');
    expect(res.body.wrappedKeyPasskey).toBeUndefined();
  });
});

describe('Admin (M8, demo 7 and 8)', () => {
  let admin: Staff;
  let target: Staff;
  let adminAgent: Agent;
  let adminCsrf: string;

  beforeAll(async () => {
    admin = await signUp('Admin');
    await makeAdmin(admin.email);
    ({ agent: adminAgent, csrf: adminCsrf } = await signIn(admin));
    target = await signUp('Target');
    await target.agent.post(api('/vault/items')).set('x-csrf-token', target.csrf).send({ encryptedData: seal(target.vaultKey, '{"site":"Secret","password":"admin-must-not-see"}') }).expect(201);
  });

  it('is closed to staff', async () => {
    await target.agent.get(api('/admin/users')).expect(403);
  });

  it('lists and searches staff with devices and status, never vault data (SR-05)', async () => {
    const res = await adminAgent.get(api(`/admin/users?q=${encodeURIComponent(target.email.slice(0, 12))}`)).expect(200);
    const row = res.body.items.find((u: { email: string }) => u.email === target.email);
    expect(row).toMatchObject({ status: 'active', devices: 1, role: 'staff' });
  });

  it('disables an account and signs that person out at once (SR-15)', async () => {
    const res = await adminAgent.get(api(`/admin/users?q=${encodeURIComponent(target.email)}`)).expect(200);
    const id = res.body.items[0].id;
    await target.agent.get(api('/vault/items')).expect(200);
    const patched = await adminAgent.patch(api(`/admin/users/${id}`)).set('x-csrf-token', adminCsrf).send({ active: false }).expect(200);
    expect(patched.body.status).toBe('disabled');
    await target.agent.get(api('/vault/items')).expect(401);
    // and cannot sign back in
    const pre = await request(app.getHttpServer()).post(api('/auth/prelogin')).send({ email: target.email });
    const pw = await passwordMaterial(target.password, pre.body.salt);
    await request(app.getHttpServer()).post(api('/auth/password')).send({ email: target.email, authProof: pw.authProof }).expect(401);
    await adminAgent.patch(api(`/admin/users/${id}`)).set('x-csrf-token', adminCsrf).send({ active: true }).expect(200);
    const filtered = await adminAgent.get(api('/admin/users?status=disabled')).expect(200);
    expect(filtered.body.items.find((u: { id: string }) => u.id === id)).toBeUndefined();
  });

  it('unlocks a locked account and signs someone out everywhere (US-28)', async () => {
    const wrong = randomBytes(32).toString('base64');
    for (let i = 0; i < 5; i++) await request(app.getHttpServer()).post(api('/auth/password')).send({ email: target.email, authProof: wrong });
    const locked = await adminAgent.get(api('/admin/users?status=locked')).expect(200);
    const row = locked.body.items.find((u: { email: string }) => u.email === target.email);
    expect(row.status).toBe('locked');
    await adminAgent.post(api(`/admin/users/${row.id}/unlock`)).set('x-csrf-token', adminCsrf).expect(200);
    const session = await signIn(target);
    const revoked = await adminAgent.post(api(`/admin/users/${row.id}/sessions/revoke`)).set('x-csrf-token', adminCsrf).expect(200);
    expect(revoked.body.ended).toBeGreaterThanOrEqual(1);
    await session.agent.get(api('/vault/items')).expect(401);
  });

  it('cannot disable itself', async () => {
    const me = await adminAgent.get(api(`/admin/users?q=${encodeURIComponent(admin.email)}`)).expect(200);
    await adminAgent.patch(api(`/admin/users/${me.body.items[0].id}`)).set('x-csrf-token', adminCsrf).send({ active: false }).expect(403);
  });

  it('logs every admin action', async () => {
    const rows: { event: string }[] = await db.query(
      `SELECT a.event FROM audit_log a JOIN "user" u ON u.id = a.actor_id WHERE u.email = $1`,
      [admin.email],
    );
    const events = rows.map((r) => r.event);
    expect(events).toEqual(expect.arrayContaining(['admin.user_disabled', 'admin.user_enabled', 'admin.user_unlocked', 'admin.sessions_revoked']));
  });

  it('proves no admin endpoint returns any vault data or key material (SR-05)', async () => {
    const list = await adminAgent.get(api('/admin/users?pageSize=100')).expect(200);
    const details = await Promise.all(list.body.items.map((u: { id: string }) => adminAgent.get(api(`/admin/users/${u.id}`)).expect(200)));
    const everything = JSON.stringify([list.body, ...details.map((d) => d.body)]);
    const [secret] = await db.query(
      `SELECT u.auth_hash, u.salt, u.wrapped_key_pw, v.encrypted_data, p.wrapped_key_passkey
       FROM "user" u JOIN vault_item v ON v.user_id = u.id JOIN passkey p ON p.user_id = u.id WHERE u.email = $1 LIMIT 1`,
      [target.email],
    );
    for (const value of Object.values(secret) as string[]) expect(everything).not.toContain(value);
    for (const key of ['encryptedData', 'encrypted_data', 'wrappedKey', 'authHash', 'auth_hash', 'salt']) expect(everything).not.toContain(key);
    expect(everything).not.toContain('admin-must-not-see');
  });
});

describe('Review fixes', () => {
  it('S1: has no dev inbox unless DEV_INBOX=true', async () => {
    await request(app.getHttpServer()).get(api('/dev/inbox')).expect(404);
  });

  it('S2: ignores a faked X-Forwarded-For (audit keeps the real address)', async () => {
    const s = await signUp('Proxy');
    await request(app.getHttpServer()).post(api('/auth/password')).set('X-Forwarded-For', '6.6.6.6').send({ email: s.email, authProof: randomBytes(32).toString('base64') }).expect(401);
    const rows: { ip: string }[] = await db.query(
      `SELECT a.ip FROM audit_log a JOIN "user" u ON u.id = a.user_id WHERE u.email = $1 AND a.event = 'signin.password_failed'`,
      [s.email],
    );
    expect(rows[0].ip).not.toBe('6.6.6.6');
  });

  it('S3: 20 parallel guesses: only 5 are checked, the rest are refused unchecked', async () => {
    const s = await signUp('Race');
    const wrong = randomBytes(32).toString('base64');
    const res = await Promise.all(Array.from({ length: 20 }, () => request(app.getHttpServer()).post(api('/auth/password')).send({ email: s.email, authProof: wrong })));
    expect(res.filter((r) => r.status === 401)).toHaveLength(4);
    // the 5th check fails and locks (423); the other 15 are refused unchecked (423 locked or 429 in flight)
    expect(res.filter((r) => r.status === 423 || r.status === 429)).toHaveLength(16);
    const [{ n }] = await db.query(
      `SELECT count(*)::int AS n FROM audit_log a JOIN "user" u ON u.id = a.user_id WHERE u.email = $1 AND a.event = 'signin.password_failed'`,
      [s.email],
    );
    expect(n).toBe(5);
  });

  it('S3: many correct sign-ins at once never lock the account', async () => {
    const s = await signUp('Burst');
    const pre = await request(app.getHttpServer()).post(api('/auth/prelogin')).send({ email: s.email });
    const pw = await passwordMaterial(s.password, pre.body.salt);
    const res = await Promise.all(Array.from({ length: 20 }, () => request(app.getHttpServer()).post(api('/auth/password')).send({ email: s.email, authProof: pw.authProof })));
    expect(res.every((r) => r.status === 200 || r.status === 429)).toBe(true);
    const [row] = await db.query(`SELECT failed_attempts, locked_until FROM "user" WHERE email = $1`, [s.email]);
    expect(row).toEqual({ failed_attempts: 0, locked_until: null });
    await signIn(s);
  });

  it('S3: a correct password does not use up an attempt', async () => {
    const s = await signUp('Steady');
    for (let i = 0; i < 6; i++) await signIn(s);
    const [row] = await db.query(`SELECT failed_attempts, locked_until FROM "user" WHERE email = $1`, [s.email]);
    expect(row).toEqual({ failed_attempts: 0, locked_until: null });
  });

  it('S4: Face ID recovery still works while the password is locked', async () => {
    const s = await signUp('Locked');
    const wrong = randomBytes(32).toString('base64');
    for (let i = 0; i < 5; i++) await request(app.getHttpServer()).post(api('/auth/password')).send({ email: s.email, authProof: wrong });
    const opts = await request(app.getHttpServer()).post(api('/recovery/passkey/options')).expect(200);
    await request(app.getHttpServer()).post(api('/recovery/passkey/verify')).send({ response: s.device.assert(opts.body) }).expect(200);
  });

  it('S4: failed Face ID recoveries lock recovery only, not sign-in', async () => {
    const s = await signUp('Recov');
    let last = 0;
    for (let i = 0; i < 5; i++) {
      const o = await request(app.getHttpServer()).post(api('/recovery/passkey/options'));
      last = (await request(app.getHttpServer()).post(api('/recovery/passkey/verify')).send({ response: s.device.assert(o.body, { tamper: true }) })).status;
    }
    expect(last).toBe(423);
    const o = await request(app.getHttpServer()).post(api('/recovery/passkey/options'));
    await request(app.getHttpServer()).post(api('/recovery/passkey/verify')).send({ response: s.device.assert(o.body) }).expect(423);
    // sign-in is unaffected: signIn() expects 200 at every step
    await signIn(s);
  });

  it('S5: sends at most one sign-up email a minute to the same address', async () => {
    const email = uniqueEmail('bomb');
    for (let i = 0; i < 5; i++) await request(app.getHttpServer()).post(api('/signup/start')).send({ email, name: 'B' }).expect(202);
    expect(mail.sent.filter((m) => m.to === email)).toHaveLength(1);
  });

  it('S7: enforces the vault quota and frees space on delete', async () => {
    const s = await signUp('Quota');
    const ids: string[] = [];
    for (let i = 0; i < 25; i++) {
      const r = await s.agent.post(api('/vault/items')).set('x-csrf-token', s.csrf).send({ encryptedData: seal(s.vaultKey, `item ${i}`) }).expect(201);
      ids.push(r.body.id);
    }
    const full = await s.agent.post(api('/vault/items')).set('x-csrf-token', s.csrf).send({ encryptedData: seal(s.vaultKey, 'one too many') }).expect(413);
    expect(full.body.code).toBe('VAULT_FULL');
    await s.agent.delete(api(`/vault/items/${ids[0]}`)).set('x-csrf-token', s.csrf).expect(200);
    await s.agent.post(api('/vault/items')).set('x-csrf-token', s.csrf).send({ encryptedData: seal(s.vaultKey, 'fits now') }).expect(201);
  });

  it('S8: refuses non-JSON bodies with 415', async () => {
    const res = await request(app.getHttpServer()).post(api('/auth/password')).type('form').send('email=a@thebridge.com&authProof=x').expect(415);
    expect(res.body.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('O1: a mail outage never fails a change that was saved', async () => {
    const s = await signUp('Outage');
    const transport = (mail as unknown as { transport: { sendMail: unknown } }).transport;
    const original = transport.sendMail;
    transport.sendMail = async () => {
      throw new Error('SMTP down');
    };
    try {
      await request(app.getHttpServer()).post(api('/signup/start')).send({ email: uniqueEmail('during'), name: 'D' }).expect(202);
      const opts = await request(app.getHttpServer()).post(api('/recovery/passkey/options'));
      const v = await request(app.getHttpServer()).post(api('/recovery/passkey/verify')).send({ response: s.device.assert(opts.body) }).expect(200);
      const pw = await passwordMaterial('a new password during outage');
      await request(app.getHttpServer())
        .post(api('/recovery/complete'))
        .send({ recoveryToken: v.body.recoveryToken, salt: pw.salt, kdfParams: pw.kdfParams, authProof: pw.authProof, wrappedKeyPw: seal(pw.wrapKey, open(s.devicePrf, v.body.wrappedKeyPasskey)) })
        .expect(200);
    } finally {
      transport.sendMail = original;
    }
  });

  it('O3: tags every response with a request ID, and echoes a valid one back', async () => {
    const a = await request(app.getHttpServer()).get(api('/health/live')).expect(200);
    expect(a.headers['x-request-id']).toMatch(/^[\w-]{8,64}$/);
    const b = await request(app.getHttpServer()).get(api('/health/live')).set('x-request-id', 'trace-1234abcd').expect(200);
    expect(b.headers['x-request-id']).toBe('trace-1234abcd');
  });

  it('O4: separates liveness from readiness', async () => {
    const live = await request(app.getHttpServer()).get(api('/health/live')).expect(200);
    expect(live.body.status).toBe('ok');
    const ready = await request(app.getHttpServer()).get(api('/health/ready')).expect(200);
    expect(ready.body.info.db.status).toBe('up');
  });
});
