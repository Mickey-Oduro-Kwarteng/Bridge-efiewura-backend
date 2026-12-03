/**
 * Shared test harness: a real app on a fresh test database, a real recovery-key service,
 * and helpers that sign people up and in the way a browser would.
 */
import { INestApplication } from '@nestjs/common';
import { constants, generateKeyPairSync, publicEncrypt, randomBytes } from 'crypto';
import { AddressInfo } from 'net';
import { Server } from 'http';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createApp } from '../../src/bootstrap';
import { MailService } from '../../src/services/mail.service';
import { loadConfig } from '../../src/config/app-config';
import { createRecoveryKeyServer } from '../../src/recovery-key-service/server';
import { open, passwordMaterial, seal } from './client-crypto';

export const ORIGIN = 'http://localhost:5173';
export const api = (p: string) => `/api/v1${p}`;
export type Agent = ReturnType<typeof request.agent>;

export interface Staff {
  email: string;
  name: string;
  password: string;
  agent: Agent;
  csrf: string;
  vaultKey: Buffer;
}

export async function startHarness(env: Record<string, string> = {}) {
  const DB = process.env.DATABASE_URL_TEST ?? 'postgresql://gatehouse:gatehouse@localhost:5432/gatehouse_test';
  const setup = new DataSource({ type: 'postgres', url: DB });
  await setup.initialize();
  await setup.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await setup.destroy();

  // Company recovery key + the separate recovery-key service, on a random local port.
  const company = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const serviceToken = randomBytes(32).toString('hex');
  const keyService: Server = createRecoveryKeyServer({ privateKeyPem: company.privateKey, serviceToken, log: () => undefined });
  await new Promise<void>((r) => keyService.listen(0, '127.0.0.1', () => r()));
  const servicePort = (keyService.address() as AddressInfo).port;

  const app: INestApplication = await createApp(
    loadConfig({
      NODE_ENV: 'test',
      DATABASE_URL: DB,
      SERVER_SECRET: 'test-secret-test-secret-test-secret-123',
      WEB_ORIGIN: ORIGIN,
      RECOVERY_PUBLIC_KEY_PEM: company.publicKey,
      RECOVERY_SERVICE_URL: `http://127.0.0.1:${servicePort}`,
      RECOVERY_SERVICE_TOKEN: serviceToken,
      ...env,
    }),
  );
  await app.init();
  const db = app.get(DataSource);
  const mail = app.get(MailService);
  const http = () => request(app.getHttpServer());

  const companyWrap = (vaultKey: Buffer) =>
    publicEncrypt({ key: company.publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, vaultKey).toString('base64');

  function lastLink(to: string, path = 'token='): string {
    const m = [...mail.sent].reverse().find((x) => x.to === to && x.text.includes(path));
    if (!m) throw new Error(`no mail with ${path} for ${to}`);
    return m.text.match(new RegExp(`${path.replace('?', '\\?')}([A-Za-z0-9_-]+)`))![1];
  }

  /** The latest 6-digit code emailed to this address. */
  function lastCode(to: string): string {
    const m = [...mail.sent].reverse().find((x) => x.to === to && /code/.test(x.subject));
    if (!m) throw new Error(`no code email for ${to}`);
    return m.text.match(/^\s+(\d{6})$/m)![1];
  }

  async function signUp(name: string, password = 'correct horse battery staple'): Promise<Staff> {
    const email = `${name.toLowerCase()}.${randomBytes(4).toString('hex')}@thebridge.com`;
    const agent = request.agent(app.getHttpServer());
    await agent.post(api('/signup/start')).send({ email, name }).expect(202);
    const token = lastLink(email);
    const vaultKey = randomBytes(32);
    const pw = await passwordMaterial(password);
    const done = await agent
      .post(api('/signup/complete'))
      .send({ token, salt: pw.salt, kdfParams: pw.kdfParams, authProof: pw.authProof, wrappedKeyPw: seal(pw.wrapKey, vaultKey), wrappedKeyCompany: companyWrap(vaultKey) })
      .expect(201);
    return { email, name, password, agent, csrf: done.body.csrfToken, vaultKey };
  }

  /** Password, then the emailed code, the way a browser would. */
  async function signIn(s: Pick<Staff, 'email' | 'password'>) {
    const agent = request.agent(app.getHttpServer());
    const pre = await agent.post(api('/auth/prelogin')).send({ email: s.email }).expect(200);
    const pw = await passwordMaterial(s.password, pre.body.salt);
    const step1 = await agent.post(api('/auth/password')).send({ email: s.email, authProof: pw.authProof }).expect(200);
    const step2 = await agent.post(api('/auth/code')).set('x-csrf-token', step1.body.csrfToken).send({ code: lastCode(s.email) }).expect(200);
    return { agent, csrf: step2.body.csrfToken as string, vaultKey: open(pw.wrapKey, step2.body.vault.wrappedKeyPw) };
  }

  /** Makes the session's last code check older than 5 minutes. */
  async function staleStepUp(email: string) {
    await db.query(`UPDATE session SET step_up_at = now() - interval '6 minutes' WHERE user_id = (SELECT id FROM "user" WHERE email = $1)`, [email]);
  }

  /** Fresh emailed-code check on an existing session (SR-09). */
  async function stepUp(agent: Agent, csrf: string, email: string) {
    await agent.post(api('/account/step-up/send')).set('x-csrf-token', csrf).expect(200);
    await agent.post(api('/account/step-up/verify')).set('x-csrf-token', csrf).send({ code: lastCode(email) }).expect(200);
  }

  async function makeAdmin(s: Staff) {
    await db.query(`UPDATE "user" SET role = 'admin' WHERE email = $1`, [s.email]);
    return signIn(s);
  }

  async function close() {
    await app.close();
    await new Promise<void>((r) => keyService.close(() => r()));
  }

  return { app, db, mail, http, signUp, signIn, staleStepUp, stepUp, makeAdmin, lastLink, lastCode, companyWrap, serviceToken, servicePort, close };
}
