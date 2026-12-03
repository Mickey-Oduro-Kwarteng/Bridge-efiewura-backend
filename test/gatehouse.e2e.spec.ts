/**
 * End-to-end tests against a real PostgreSQL database (DATABASE_URL_TEST).
 * They walk the day-3 demo: sign-up, two-step sign-in (password + emailed code), lockout, vault, admin.
 */
import { INestApplication } from '@nestjs/common';
import { randomBytes } from 'crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createApp } from '../src/bootstrap';
import { MailService } from '../src/services/mail.service';
import { loadConfig } from '../src/config/app-config';
import { open, passwordMaterial, seal } from './helpers/client-crypto';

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
}

const api = (p: string) => `/api/v1${p}`;
const uniqueEmail = (n: string) => `${n}.${randomBytes(4).toString('hex')}@thebridge.com`;

/** The latest 6-digit code emailed to this address. */
function lastCode(to: string): string {
  const m = [...mail.sent].reverse().find((x) => x.to === to && /code/.test(x.subject));
  if (!m) throw new Error(`no code email for ${to}`);
  return m.text.match(/^\s+(\d{6})$/m)![1];
}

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

  return { email, password, agent, csrf: done.body.csrfToken, vaultKey };
}

/** Full two-step sign-in in a fresh browser. Returns the agent and the vault key it unlocked. */
async function signIn(s: Pick<Staff, 'email' | 'password'>) {
  const agent = request.agent(app.getHttpServer());
  const pre = await agent.post(api('/auth/prelogin')).send({ email: s.email }).expect(200);
  const pw = await passwordMaterial(s.password, pre.body.salt);
  const step1 = await agent.post(api('/auth/password')).send({ email: s.email, authProof: pw.authProof }).expect(200);
  const step2 = await agent.post(api('/auth/code')).set('x-csrf-token', step1.body.csrfToken).send({ code: lastCode(s.email) }).expect(200);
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

  it('signs in straight after sign-up: the link proved the mailbox, the password was just set (US-03)', async () => {
    const s = await signUp('Kofi');
    await s.agent.get(api('/vault/items')).expect(200);
    const me = await s.agent.get(api('/auth/session')).expect(200);
    expect(me.body.stage).toBe('full');
    // and a later sign-in needs the password and an emailed code
    const again = await signIn(s);
    expect(again.vaultKey.equals(s.vaultKey)).toBe(true);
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
    expect(step1.body).toMatchObject({ next: 'code', expiresInMinutes: 10, resendAfterSeconds: 30 });
    expect(step1.body.sentTo).toMatch(/^am\*+@thebridge\.com$/);
    const vault = await agent.get(api('/vault/items')).expect(401);
    expect(vault.body.code).toBe('SESSION_STAGE');
    // a partial session can't do a step-up either
    await agent.post(api('/account/step-up/send')).set('x-csrf-token', step1.body.csrfToken).expect(401);
  });

  it('completes with the emailed code and returns the wrapped vault key that the password opens', async () => {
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

  it('counts wrong emailed codes too', async () => {
    const s = await signUp('Abena');
    const pre = await request(app.getHttpServer()).post(api('/auth/prelogin')).send({ email: s.email });
    const pw = await passwordMaterial(s.password, pre.body.salt);
    let status = 0;
    for (let i = 0; i < 5; i++) {
      const agent = request.agent(app.getHttpServer());
      const step1 = await agent.post(api('/auth/password')).send({ email: s.email, authProof: pw.authProof }).expect(200);
      const wrong = String((Number(lastCode(s.email)) + 1) % 1_000_000).padStart(6, '0');
      const r = await agent.post(api('/auth/code')).set('x-csrf-token', step1.body.csrfToken).send({ code: wrong });
      status = r.status;
      if (i < 4) expect(r.body.code).toBe('OTP_INVALID');
      else expect(String(r.headers['set-cookie'])).toMatch(/gh_session=;/); // the session ended with the lockout
    }
    expect(status).toBe(423);
  });
});

describe('Emailed codes (SR-02, SR-09)', () => {
  let s: Staff;
  beforeAll(async () => {
    s = await signUp('Efua');
  });

  async function passwordStep() {
    const agent = request.agent(app.getHttpServer());
    const pre = await agent.post(api('/auth/prelogin')).send({ email: s.email }).expect(200);
    const pw = await passwordMaterial(s.password, pre.body.salt);
    const step1 = await agent.post(api('/auth/password')).send({ email: s.email, authProof: pw.authProof }).expect(200);
    return { agent, csrf: step1.body.csrfToken as string };
  }
  const flip = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

  it('emails a 6-digit code to the work address only, with a "This wasn\'t me" link', async () => {
    await passwordStep();
    const m = [...mail.sent].reverse().find((x) => x.to === s.email && /sign-in code/.test(x.subject))!;
    expect(m.text).toMatch(/^\s+\d{6}$/m);
    expect(m.text).toMatch(/security\/not-me\?token=/);
    expect(m.subject).not.toMatch(/\d{6}/); // the code never shows in a lock-screen preview
    const [row] = await db.query(`SELECT code_hash FROM otp_code ORDER BY created_at DESC LIMIT 1`);
    expect(row.code_hash).not.toContain(lastCode(s.email)); // only a hash is stored
  });

  it('works once, even when the right code is sent twice at the same moment', async () => {
    const { agent, csrf } = await passwordStep();
    const code = lastCode(s.email);
    const [a, b] = await Promise.all([
      agent.post(api('/auth/code')).set('x-csrf-token', csrf).send({ code }),
      agent.post(api('/auth/code')).set('x-csrf-token', csrf).send({ code }),
    ]);
    expect([a.status, b.status].filter((x) => x === 200)).toHaveLength(1);
  });

  it("only works for the session it was sent to", async () => {
    const one = await passwordStep();
    const codeForOne = lastCode(s.email);
    const two = await passwordStep();
    expect(lastCode(s.email)).not.toBe(codeForOne);
    const r = await two.agent.post(api('/auth/code')).set('x-csrf-token', two.csrf).send({ code: codeForOne });
    // a 1-in-a-million chance the two codes match
    if (codeForOne !== lastCode(s.email)) expect(r.body.code).toBe('OTP_INVALID');
    await one.agent.post(api('/auth/code')).set('x-csrf-token', one.csrf).send({ code: codeForOne }).expect(200);
  });

  it('says how many tries are left, and dies after 5 wrong tries', async () => {
    await db.query(`UPDATE "user" SET failed_attempts = 0, locked_until = NULL WHERE email = $1`, [s.email]);
    const { agent, csrf } = await passwordStep();
    const code = lastCode(s.email);
    const first = await agent.post(api('/auth/code')).set('x-csrf-token', csrf).send({ code: flip(code) }).expect(401);
    expect(first.body).toMatchObject({ code: 'OTP_INVALID', triesLeft: 4 });
    await db.query(`UPDATE otp_code SET attempts = 4 WHERE code_hash = (SELECT code_hash FROM otp_code ORDER BY created_at DESC LIMIT 1)`);
    await agent.post(api('/auth/code')).set('x-csrf-token', csrf).send({ code: flip(code) }).expect(401);
    await db.query(`UPDATE "user" SET failed_attempts = 0, locked_until = NULL WHERE email = $1`, [s.email]);
    const dead = await agent.post(api('/auth/code')).set('x-csrf-token', csrf).send({ code }).expect(410);
    expect(dead.body.code).toBe('OTP_EXPIRED');
  });

  it('expires after 10 minutes', async () => {
    const { agent, csrf } = await passwordStep();
    const code = lastCode(s.email);
    await db.query(`UPDATE otp_code SET expires_at = now() - interval '1 second' WHERE used_at IS NULL`);
    const r = await agent.post(api('/auth/code')).set('x-csrf-token', csrf).send({ code }).expect(410);
    expect(r.body.code).toBe('OTP_EXPIRED');
  });

  it('resends after 30 seconds; the new code replaces the old one', async () => {
    const { agent, csrf } = await passwordStep();
    const old = lastCode(s.email);
    const soon = await agent.post(api('/auth/code/resend')).set('x-csrf-token', csrf).expect(429);
    expect(soon.body.code).toBe('OTP_COOLDOWN');
    expect(soon.body.retryAfterSeconds).toBeGreaterThan(0);
    await db.query(`UPDATE otp_code SET created_at = now() - interval '31 seconds'`);
    const again = await agent.post(api('/auth/code/resend')).set('x-csrf-token', csrf).expect(200);
    expect(again.body).toMatchObject({ expiresInMinutes: 10, resendAfterSeconds: 30 });
    const fresh = lastCode(s.email);
    if (fresh !== old) {
      const r = await agent.post(api('/auth/code')).set('x-csrf-token', csrf).send({ code: old });
      expect(r.body.code).toBe('OTP_INVALID'); // the old code was cancelled: only the new one counts
    }
    await agent.post(api('/auth/code')).set('x-csrf-token', csrf).send({ code: fresh }).expect(200);
  });

  it('stops after 5 codes in an hour for one sign-in', async () => {
    const { agent, csrf } = await passwordStep();
    for (let i = 0; i < 4; i++) {
      await db.query(`UPDATE otp_code SET created_at = created_at - interval '31 seconds'`);
      await agent.post(api('/auth/code/resend')).set('x-csrf-token', csrf).expect(200);
    }
    await db.query(`UPDATE otp_code SET created_at = created_at - interval '31 seconds'`);
    const r = await agent.post(api('/auth/code/resend')).set('x-csrf-token', csrf).expect(429);
    expect(r.body.code).toBe('OTP_LIMIT');
  });

  it('refuses anything but 6 digits', async () => {
    const { agent, csrf } = await passwordStep();
    for (const code of ['12345', '1234567', 'abcdef', ' 12345']) {
      await agent.post(api('/auth/code')).set('x-csrf-token', csrf).send({ code }).expect(400);
    }
  });

  it('a step-up code is not a sign-in code, and vice versa', async () => {
    const signedIn = await signIn(s);
    await signedIn.agent.post(api('/account/step-up/send')).set('x-csrf-token', signedIn.csrf).expect(200);
    const m = [...mail.sent].reverse().find((x) => x.to === s.email)!;
    expect(m.subject).toMatch(/confirmation code/);
    const { agent, csrf } = await passwordStep();
    const stepUpCode = m.text.match(/^\s+(\d{6})$/m)![1];
    if (stepUpCode !== lastCode(s.email)) {
      const r = await agent.post(api('/auth/code')).set('x-csrf-token', csrf).send({ code: stepUpCode });
      expect(r.body.code).toBe('OTP_INVALID');
    }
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

  it('lists and searches staff with status, never vault data (SR-05)', async () => {
    const res = await adminAgent.get(api(`/admin/users?q=${encodeURIComponent(target.email.slice(0, 12))}`)).expect(200);
    const row = res.body.items.find((u: { email: string }) => u.email === target.email);
    expect(row).toMatchObject({ status: 'active', role: 'staff' });
    expect(row.devices).toBeUndefined();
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
      `SELECT u.auth_hash, u.salt, u.wrapped_key_pw, v.encrypted_data
       FROM "user" u JOIN vault_item v ON v.user_id = u.id WHERE u.email = $1 LIMIT 1`,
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
    // the code check is done before the outage; the password change's alert email then fails
    const signedIn = await signIn(s);
    await signedIn.agent.post(api('/account/step-up/send')).set('x-csrf-token', signedIn.csrf).expect(200);
    await signedIn.agent.post(api('/account/step-up/verify')).set('x-csrf-token', signedIn.csrf).send({ code: lastCode(s.email) }).expect(200);
    const pre = await request(app.getHttpServer()).post(api('/auth/prelogin')).send({ email: s.email });
    const current = await passwordMaterial(s.password, pre.body.salt);
    const next = await passwordMaterial('a new password during outage');
    try {
      await request(app.getHttpServer()).post(api('/signup/start')).send({ email: uniqueEmail('during'), name: 'D' }).expect(202);
      // sign-in step 1 still answers: the person can ask for the code again once mail is back
      await request(app.getHttpServer()).post(api('/auth/password')).send({ email: s.email, authProof: current.authProof }).expect(200);
      await signedIn.agent
        .post(api('/account/password'))
        .set('x-csrf-token', signedIn.csrf)
        .send({ currentAuthProof: current.authProof, salt: next.salt, kdfParams: next.kdfParams, authProof: next.authProof, wrappedKeyPw: seal(next.wrapKey, s.vaultKey) })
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
