/** End-to-end tests for the follow-up tickets GH-12 to GH-19, against a real database and recovery-key service. */
import { constants, generateKeyPairSync, privateDecrypt, randomBytes } from 'crypto';
import request from 'supertest';
import { Housekeeping } from '../src/app.module';
import { open, passwordMaterial, seal } from './helpers/client-crypto';
import { api, startHarness, Staff } from './helpers/harness';

let h: Awaited<ReturnType<typeof startHarness>>;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => {
  await h?.close();
});

describe('GH-12 emailed-code step-up (SR-09)', () => {
  it('a sensitive action needs a code check in the last 5 minutes', async () => {
    const s = await h.signUp('Step');
    await h.staleStepUp(s.email);
    const next = await passwordMaterial('another new password');
    const pre = await h.http().post(api('/auth/prelogin')).send({ email: s.email });
    const current = await passwordMaterial(s.password, pre.body.salt);
    const body = { currentAuthProof: current.authProof, salt: next.salt, kdfParams: next.kdfParams, authProof: next.authProof, wrappedKeyPw: seal(next.wrapKey, s.vaultKey) };
    const refused = await s.agent.post(api('/account/password')).set('x-csrf-token', s.csrf).send(body).expect(403);
    expect(refused.body.code).toBe('STEP_UP_REQUIRED');

    const sent = await s.agent.post(api('/account/step-up/send')).set('x-csrf-token', s.csrf).expect(200);
    expect(sent.body).toMatchObject({ expiresInMinutes: 10, resendAfterSeconds: 30 });
    const ok = await s.agent.post(api('/account/step-up/verify')).set('x-csrf-token', s.csrf).send({ code: h.lastCode(s.email) }).expect(200);
    expect(ok.body).toEqual({ ok: true, validForMinutes: 5 });
    await s.agent.post(api('/account/password')).set('x-csrf-token', s.csrf).send(body).expect(200);
  });

  it('wrong step-up codes count toward the lockout, and the lock ends the session', async () => {
    const s = await h.signUp('Guess');
    let last = 0;
    for (let i = 0; i < 5; i++) {
      await h.db.query(`UPDATE otp_code SET created_at = created_at - interval '31 seconds'`);
      await s.agent.post(api('/account/step-up/send')).set('x-csrf-token', s.csrf).expect(200);
      const wrong = String((Number(h.lastCode(s.email)) + 1) % 1_000_000).padStart(6, '0');
      const r = await s.agent.post(api('/account/step-up/verify')).set('x-csrf-token', s.csrf).send({ code: wrong });
      last = r.status;
      if (i < 4) expect(r.body.code).toBe('OTP_INVALID');
    }
    expect(last).toBe(423);
    await s.agent.get(api('/vault/items')).expect(401);
  });
});

describe('GH-07 my profile', () => {
  it('returns my details, and nothing secret', async () => {
    const s = await h.signUp('Profile');
    const res = await s.agent.get(api('/account')).expect(200);
    expect(res.body).toMatchObject({ email: s.email, name: 'Profile', role: 'staff', needsCompanyCopy: false });
    expect(res.body.devices).toBeUndefined();
    const text = JSON.stringify(res.body);
    for (const secret of ['authHash', 'auth_hash', 'salt', 'wrappedKey', 'encryptedData', 'publicKey', 'credentialId']) expect(text).not.toContain(secret);
    await h.http().get(api('/account')).expect(401);
  });
});

describe('GH-13 change master password and sessions', () => {
  it('changes the password with the current one + an emailed code, ends other sessions, keeps the vault', async () => {
    const s = await h.signUp('Pass');
    await s.agent.post(api('/vault/items')).set('x-csrf-token', s.csrf).send({ encryptedData: seal(s.vaultKey, 'keep me') }).expect(201);
    const other = await h.signIn(s);
    const pre = await h.http().post(api('/auth/prelogin')).send({ email: s.email });
    const current = await passwordMaterial(s.password, pre.body.salt);
    const next = await passwordMaterial('a brand new master password');
    const body = { currentAuthProof: current.authProof, salt: next.salt, kdfParams: next.kdfParams, authProof: next.authProof, wrappedKeyPw: seal(next.wrapKey, s.vaultKey) };

    const wrong = await s.agent.post(api('/account/password')).set('x-csrf-token', s.csrf).send({ ...body, currentAuthProof: randomBytes(32).toString('base64') }).expect(401);
    expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
    const done = await s.agent.post(api('/account/password')).set('x-csrf-token', s.csrf).send(body).expect(200);
    expect(done.body.otherSessionsEnded).toBeGreaterThanOrEqual(1);
    await other.agent.get(api('/vault/items')).expect(401);
    await s.agent.get(api('/vault/items')).expect(200);

    const back = await h.signIn({ email: s.email, password: 'a brand new master password' });
    const list = await back.agent.get(api('/vault/items')).expect(200);
    expect(open(back.vaultKey, list.body.items[0].encryptedData).toString()).toBe('keep me');
    expect(h.mail.sent.some((m) => m.to === s.email && /password was changed/.test(m.subject))).toBe(true);
  });

  it('lets an older account add its missing company recovery copy on a password change (GH-16)', async () => {
    const s = await h.signUp('Older');
    await h.db.query(`UPDATE "user" SET wrapped_key_company = NULL WHERE email = $1`, [s.email]);
    expect((await s.agent.get(api('/account')).expect(200)).body.needsCompanyCopy).toBe(true);
    const pre = await h.http().post(api('/auth/prelogin')).send({ email: s.email });
    const current = await passwordMaterial(s.password, pre.body.salt);
    const next = await passwordMaterial('new password with copy');
    const body = { currentAuthProof: current.authProof, salt: next.salt, kdfParams: next.kdfParams, authProof: next.authProof, wrappedKeyPw: seal(next.wrapKey, s.vaultKey) };
    const missing = await s.agent.post(api('/account/password')).set('x-csrf-token', s.csrf).send(body).expect(400);
    expect(missing.body.code).toBe('COMPANY_COPY_REQUIRED');
    await s.agent.post(api('/account/password')).set('x-csrf-token', s.csrf).send({ ...body, wrappedKeyCompany: h.companyWrap(s.vaultKey) }).expect(200);
    expect((await s.agent.get(api('/account')).expect(200)).body.needsCompanyCopy).toBe(false);
    // and a later change can't swap the existing copy for another one
    const again = await passwordMaterial('third password here', undefined);
    const pre2 = await h.http().post(api('/auth/prelogin')).send({ email: s.email });
    const cur2 = await passwordMaterial('new password with copy', pre2.body.salt);
    const [before] = await h.db.query(`SELECT wrapped_key_company FROM "user" WHERE email = $1`, [s.email]);
    await s.agent
      .post(api('/account/password'))
      .set('x-csrf-token', s.csrf)
      .send({ currentAuthProof: cur2.authProof, salt: again.salt, kdfParams: again.kdfParams, authProof: again.authProof, wrappedKeyPw: seal(again.wrapKey, s.vaultKey), wrappedKeyCompany: h.companyWrap(randomBytes(32)) })
      .expect(200);
    const [after] = await h.db.query(`SELECT wrapped_key_company FROM "user" WHERE email = $1`, [s.email]);
    expect(after.wrapped_key_company).toBe(before.wrapped_key_company);
  });

  it('needs a fresh emailed-code check to change the password', async () => {
    const s = await h.signUp('Stale');
    await h.staleStepUp(s.email);
    const next = await passwordMaterial('another new password');
    const res = await s.agent
      .post(api('/account/password'))
      .set('x-csrf-token', s.csrf)
      .send({ currentAuthProof: next.authProof, salt: next.salt, kdfParams: next.kdfParams, authProof: next.authProof, wrappedKeyPw: seal(next.wrapKey, s.vaultKey) })
      .expect(403);
    expect(res.body.code).toBe('STEP_UP_REQUIRED');
  });

  it('lists sessions and ends one', async () => {
    const s = await h.signUp('Sess');
    const other = await h.signIn(s);
    const list = await s.agent.get(api('/account/sessions')).expect(200);
    expect(list.body).toHaveLength(2);
    expect(list.body.filter((x: { current: boolean }) => x.current)).toHaveLength(1);
    const target = list.body.find((x: { current: boolean }) => !x.current);
    await s.agent.delete(api(`/account/sessions/${target.id}`)).set('x-csrf-token', s.csrf).expect(200);
    await other.agent.get(api('/vault/items')).expect(401);
    await s.agent.get(api('/vault/items')).expect(200);
  });
});

describe('GH-14 trash', () => {
  it('moves to trash, restores, deletes for good, and purges after 30 days', async () => {
    const s = await h.signUp('Trash');
    const mk = async (t: string) => (await s.agent.post(api('/vault/items')).set('x-csrf-token', s.csrf).send({ encryptedData: seal(s.vaultKey, t) }).expect(201)).body.id as string;
    const [a, b, c] = [await mk('a'), await mk('b'), await mk('c')];
    for (const id of [a, b, c]) await s.agent.delete(api(`/vault/items/${id}`)).set('x-csrf-token', s.csrf).expect(200);
    const trash = await s.agent.get(api('/vault/trash')).expect(200);
    expect(trash.body).toHaveLength(3);
    expect(open(s.vaultKey, trash.body.find((t: { id: string }) => t.id === a).encryptedData).toString()).toBe('a');

    await s.agent.post(api(`/vault/items/${a}/restore`)).set('x-csrf-token', s.csrf).expect(200);
    expect((await s.agent.get(api('/vault/items')).expect(200)).body.items.map((i: { id: string }) => i.id)).toEqual([a]);

    await s.agent.delete(api(`/vault/trash/${b}`)).set('x-csrf-token', s.csrf).expect(200);
    await s.agent.post(api(`/vault/items/${b}/restore`)).set('x-csrf-token', s.csrf).expect(404);

    await h.db.query(`UPDATE vault_item SET deleted_at = now() - interval '31 days' WHERE id = $1`, [c]);
    await h.app.get(Housekeeping).run();
    const [row] = await h.db.query(`SELECT encrypted_data, purged_at FROM vault_item WHERE id = $1`, [c]);
    expect(row.encrypted_data).toBe('');
    expect(row.purged_at).not.toBeNull();
    expect((await s.agent.get(api('/vault/trash')).expect(200)).body).toHaveLength(0);
  });
});

describe('GH-18 my activity', () => {
  it('shows sign-ins and failures, newest first, without other people', async () => {
    const s = await h.signUp('Act');
    await h.http().post(api('/auth/password')).send({ email: s.email, authProof: randomBytes(32).toString('base64') }).expect(401);
    // a wrong emailed code
    const pre = await h.http().post(api('/auth/prelogin')).send({ email: s.email });
    const pw = await passwordMaterial(s.password, pre.body.salt);
    const browser = request.agent(h.app.getHttpServer());
    const step1 = await browser.post(api('/auth/password')).send({ email: s.email, authProof: pw.authProof }).expect(200);
    const wrong = String((Number(h.lastCode(s.email)) + 1) % 1_000_000).padStart(6, '0');
    await browser.post(api('/auth/code')).set('x-csrf-token', step1.body.csrfToken).send({ code: wrong }).expect(401);
    await h.signIn(s);
    const res = await s.agent.get(api('/account/activity')).expect(200);
    const labels = res.body.items.map((i: { label: string }) => i.label);
    expect(labels[0]).toBe('Signed in');
    expect(labels).toEqual(expect.arrayContaining(['Wrong master password', 'Wrong sign-in code']));
    const other = await h.signUp('Elsewhere');
    expect(res.body.items.some((i: { event: string }) => i.event === 'signup.completed')).toBe(false);
    expect(JSON.stringify(res.body)).not.toContain(other.email);
    const times = res.body.items.map((i: { at: string }) => new Date(i.at).getTime());
    expect([...times].sort((x, y) => y - x)).toEqual(times);
  });
});

describe("GH-17 'This wasn't me'", () => {
  it('signs out everywhere, tells IT, and works once', async () => {
    const s = await h.signUp('Notme');
    await h.stepUp(s.agent, s.csrf, s.email); // any email with a not-me link will do; the code email has one
    const other = await h.signIn(s);
    const token = h.lastLink(s.email, '/security/not-me?token=');
    const res = await h.http().post(api('/security/not-me')).send({ token }).expect(200);
    expect(res.body.ended).toBeGreaterThanOrEqual(2);
    await s.agent.get(api('/vault/items')).expect(401);
    await other.agent.get(api('/vault/items')).expect(401);
    expect(h.mail.sent.some((m) => m.to === 'it@thebridge.com' && /not them/.test(m.subject) && m.text.includes(s.email))).toBe(true);
    const again = await h.http().post(api('/security/not-me')).send({ token }).expect(200);
    expect(again.body.ended).toBe(0);
  });
});

describe('GH-19 admin audit log, settings and step-up', () => {
  let admin: Staff;
  let adminSession: { agent: Staff['agent']; csrf: string };
  beforeAll(async () => {
    admin = await h.signUp('Boss');
    adminSession = await h.makeAdmin(admin);
  });

  it('filters the audit log by person and event; staff are refused', async () => {
    const s = await h.signUp('Audited');
    await h.http().post(api('/auth/password')).send({ email: s.email, authProof: randomBytes(32).toString('base64') }).expect(401);
    const [{ id }] = await h.db.query(`SELECT id FROM "user" WHERE email = $1`, [s.email]);
    const res = await adminSession.agent.get(api(`/admin/audit?userId=${id}&event=signin.password_failed`)).expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({ event: 'signin.password_failed', userEmail: s.email });
    await s.agent.get(api('/admin/audit')).expect(403);
  });

  it('needs a fresh emailed-code check for admin changes', async () => {
    const s = await h.signUp('Target');
    const [{ id }] = await h.db.query(`SELECT id FROM "user" WHERE email = $1`, [s.email]);
    await h.staleStepUp(admin.email);
    const res = await adminSession.agent.post(api(`/admin/users/${id}/unlock`)).set('x-csrf-token', adminSession.csrf).expect(403);
    expect(res.body.code).toBe('STEP_UP_REQUIRED');
    await h.stepUp(adminSession.agent, adminSession.csrf, admin.email);
    await adminSession.agent.post(api(`/admin/users/${id}/unlock`)).set('x-csrf-token', adminSession.csrf).expect(200);
  });

  it('changes settings (logged), and the new rules take effect', async () => {
    await h.stepUp(adminSession.agent, adminSession.csrf, admin.email);
    const before = (await adminSession.agent.get(api('/admin/settings')).expect(200)).body;
    const put = await adminSession.agent.put(api('/admin/settings')).set('x-csrf-token', adminSession.csrf).send({ lockoutMaxAttempts: 3, allowedEmailDomains: ['thebridge.com', 'bridge.example'] }).expect(200);
    expect(put.body.lockoutMaxAttempts).toBe(3);
    try {
      // the new domain can sign up
      await h.http().post(api('/signup/start')).send({ email: `new.${randomBytes(3).toString('hex')}@bridge.example`, name: 'N' }).expect(202);
      // 3 failures now lock
      const s = await h.signUp('Three');
      const wrong = randomBytes(32).toString('base64');
      await h.http().post(api('/auth/password')).send({ email: s.email, authProof: wrong }).expect(401);
      await h.http().post(api('/auth/password')).send({ email: s.email, authProof: wrong }).expect(401);
      await h.http().post(api('/auth/password')).send({ email: s.email, authProof: wrong }).expect(423);
      const [log] = await h.db.query(`SELECT detail FROM audit_log WHERE event = 'admin.settings_changed' ORDER BY created_at DESC LIMIT 1`);
      expect(log.detail.lockoutMaxAttempts).toEqual({ from: before.lockoutMaxAttempts, to: 3 });
    } finally {
      await adminSession.agent.put(api('/admin/settings')).set('x-csrf-token', adminSession.csrf).send({ lockoutMaxAttempts: before.lockoutMaxAttempts, allowedEmailDomains: before.allowedEmailDomains }).expect(200);
    }
  });

  it('rejects settings that would break things', async () => {
    await h.stepUp(adminSession.agent, adminSession.csrf, admin.email);
    await adminSession.agent.put(api('/admin/settings')).set('x-csrf-token', adminSession.csrf).send({ allowedEmailDomains: [] }).expect(400);
    await adminSession.agent.put(api('/admin/settings')).set('x-csrf-token', adminSession.csrf).send({ lockoutMaxAttempts: 1 }).expect(400);
  });
});

describe('GH-16 full recovery with the company key', () => {
  let admin: Staff;
  let adminSession: { agent: Staff['agent']; csrf: string };
  beforeAll(async () => {
    admin = await h.signUp('Approver');
    adminSession = await h.makeAdmin(admin);
  });

  /** Starts a full recovery in a fresh browser; returns the browser's one-off key pair and token. */
  async function request_(s: Staff) {
    await h.http().post(api('/recovery/full/start')).send({ email: s.email }).expect(202);
    const token = h.lastLink(s.email, '/recover/full?token=');
    const oneOff = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const recipientPublicKey = oneOff.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    const v = await h.http().post(api('/recovery/full/verify')).send({ token, recipientPublicKey }).expect(201);
    return { oneOff, recoveryToken: v.body.recoveryToken as string, requestId: v.body.requestId as string };
  }

  it('one admin approves; the browser opens the vault key; every item survives; sign-in needs the new password + a code', async () => {
    const s = await h.signUp('Forgot');
    await s.agent.post(api('/vault/items')).set('x-csrf-token', s.csrf).send({ encryptedData: seal(s.vaultKey, 'bank pin') }).expect(201);
    const { oneOff, recoveryToken, requestId } = await request_(s);
    expect(h.mail.sent.some((m) => m.to === admin.email && /needs your approval/.test(m.subject))).toBe(true);
    expect((await h.http().post(api('/recovery/full/status')).send({ recoveryToken }).expect(200)).body).toMatchObject({ status: 'pending_approval', rewrappedKey: null });
    await h.http().post(api('/recovery/full/complete')).send({ recoveryToken, salt: 'AAAAAAAAAAAAAAAAAAAAAA==', kdfParams: { algorithm: 'argon2id', memoryKiB: 65536, iterations: 3, parallelism: 1 }, authProof: randomBytes(32).toString('base64'), wrappedKeyPw: seal(randomBytes(32), 'x') }).expect(409);

    const pending = await adminSession.agent.get(api('/admin/recoveries')).expect(200);
    expect(pending.body.map((r: { id: string }) => r.id)).toContain(requestId);
    await adminSession.agent.post(api(`/admin/recoveries/${requestId}/approve`)).set('x-csrf-token', adminSession.csrf).expect(200);

    const st = await h.http().post(api('/recovery/full/status')).send({ recoveryToken }).expect(200);
    expect(st.body.status).toBe('approved');
    const vaultKey = privateDecrypt({ key: oneOff.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(st.body.rewrappedKey, 'base64'));
    expect(vaultKey.equals(s.vaultKey)).toBe(true);

    const browser = request.agent(h.app.getHttpServer());
    const pw = await passwordMaterial('recovered master password');
    const done = await browser
      .post(api('/recovery/full/complete'))
      .send({ recoveryToken, salt: pw.salt, kdfParams: pw.kdfParams, authProof: pw.authProof, wrappedKeyPw: seal(pw.wrapKey, vaultKey) })
      .expect(200);
    expect(done.body).toEqual({ ok: true, next: 'sign_in' });
    await s.agent.get(api('/vault/items')).expect(401); // old sessions ended
    await browser.get(api('/vault/items')).expect(401); // completing recovery is not a sign-in

    const back = await h.signIn({ email: s.email, password: 'recovered master password' });
    const list = await back.agent.get(api('/vault/items')).expect(200);
    expect(open(back.vaultKey, list.body.items[0].encryptedData).toString()).toBe('bank pin');
    expect(h.mail.sent.some((m) => m.to === 'it@thebridge.com' && m.text.includes(s.email) && /recovered/.test(m.subject))).toBe(true);
  });

  it('an admin cannot approve their own recovery, and a rejection reaches the staff member', async () => {
    const own = await request_(admin);
    const self = await adminSession.agent.post(api(`/admin/recoveries/${own.requestId}/approve`)).set('x-csrf-token', adminSession.csrf).expect(403);
    expect(self.body.code).toBe('SELF_APPROVAL');

    const s = await h.signUp('Denied');
    const r = await request_(s);
    await adminSession.agent.post(api(`/admin/recoveries/${r.requestId}/reject`)).set('x-csrf-token', adminSession.csrf).send({ reason: 'Could not confirm by phone' }).expect(200);
    // the browser that asked sees the rejection and the reason, not just "expired"
    const st = await h.http().post(api('/recovery/full/status')).send({ recoveryToken: r.recoveryToken }).expect(200);
    expect(st.body).toMatchObject({ status: 'rejected', reason: 'Could not confirm by phone', rewrappedKey: null });
    expect(h.mail.sent.some((m) => m.to === s.email && /not approved/.test(m.subject) && m.text.includes('Could not confirm by phone'))).toBe(true);

    // the kept token can't finish a recovery
    const pw = await passwordMaterial('would-be new password');
    const done = await h
      .http()
      .post(api('/recovery/full/complete'))
      .send({ recoveryToken: r.recoveryToken, salt: pw.salt, kdfParams: pw.kdfParams, authProof: pw.authProof, wrappedKeyPw: seal(pw.wrapKey, s.vaultKey) })
      .expect(409);
    expect(done.body.code).toBe('NOT_APPROVED');

    // and it stops answering at the request's normal expiry
    await h.db.query(`UPDATE recovery_request SET expires_at = now() - interval '1 second' WHERE id = $1`, [r.requestId]);
    await h.http().post(api('/recovery/full/status')).send({ recoveryToken: r.recoveryToken }).expect(410);
  });

  it('a request replaced by a newer one reads as expired', async () => {
    const s = await h.signUp('Twice');
    const first = await request_(s);
    await h.db.query(`DELETE FROM mail_send WHERE kind = 'recovery_link'`); // skip the one-email-a-minute cooldown
    await request_(s);
    const st = await h.http().post(api('/recovery/full/status')).send({ recoveryToken: first.recoveryToken }).expect(410);
    expect(st.body.code).toBe('RECOVERY_EXPIRED');
  });

  it('approval needs a fresh emailed-code check', async () => {
    const s = await h.signUp('Waiting');
    const r = await request_(s);
    await h.staleStepUp(admin.email);
    await adminSession.agent.post(api(`/admin/recoveries/${r.requestId}/approve`)).set('x-csrf-token', adminSession.csrf).expect(403);
    await h.stepUp(adminSession.agent, adminSession.csrf, admin.email);
  });

  it('the recovery-key service refuses callers without the token, and never returns the key in the clear', async () => {
    const base = `http://127.0.0.1:${h.servicePort}`;
    const bad = await fetch(`${base}/rewrap`, { method: 'POST', headers: { authorization: 'Bearer wrong', 'content-type': 'application/json' }, body: '{}' });
    expect(bad.status).toBe(401);
    const vaultKey = randomBytes(32);
    const oneOff = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const ok = await fetch(`${base}/rewrap`, {
      method: 'POST',
      headers: { authorization: `Bearer ${h.serviceToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ wrappedKeyCompany: h.companyWrap(vaultKey), recipientPublicKey: oneOff.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') }),
    });
    const text = await ok.text();
    expect(text).not.toContain(vaultKey.toString('base64'));
    const out = privateDecrypt({ key: oneOff.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(JSON.parse(text).rewrappedKey, 'base64'));
    expect(out.equals(vaultKey)).toBe(true);
  });

  it('the recovery-key service refuses more than its hourly limit of rewraps', async () => {
    const { createRecoveryKeyServer } = await import('../src/recovery-key-service/server');
    const company = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
    const logs: Record<string, unknown>[] = [];
    const server = createRecoveryKeyServer({ privateKeyPem: company.privateKey, serviceToken: 't'.repeat(40), maxRewrapsPerHour: 2, log: (e) => logs.push(e) });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const port = (server.address() as { port: number }).port;
    const { publicEncrypt } = await import('crypto');
    const wrapped = publicEncrypt({ key: company.publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, randomBytes(32)).toString('base64');
    const recipient = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    const call = () =>
      fetch(`http://127.0.0.1:${port}/rewrap`, { method: 'POST', headers: { authorization: `Bearer ${'t'.repeat(40)}`, 'content-type': 'application/json' }, body: JSON.stringify({ wrappedKeyCompany: wrapped, recipientPublicKey: recipient }) }).then((r) => r.status);
    expect([await call(), await call(), await call()]).toEqual([200, 200, 429]);
    expect(logs.some((l) => l.reason === 'hourly limit reached')).toBe(true);
    await new Promise<void>((r) => server.close(() => r()));
  });

  it('sign-up must include the company copy when a company key is set up', async () => {
    const email = `nocopy.${randomBytes(3).toString('hex')}@thebridge.com`;
    await h.http().post(api('/signup/start')).send({ email, name: 'N' }).expect(202);
    const pw = await passwordMaterial('a long enough password');
    const res = await h.http()
      .post(api('/signup/complete'))
      .send({ token: h.lastLink(email), salt: pw.salt, kdfParams: pw.kdfParams, authProof: pw.authProof, wrappedKeyPw: seal(pw.wrapKey, randomBytes(32)) })
      .expect(400);
    expect(res.body.code).toBe('COMPANY_COPY_REQUIRED');
  });
});
