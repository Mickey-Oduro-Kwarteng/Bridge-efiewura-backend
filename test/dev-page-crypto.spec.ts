/**
 * The local test page's browser crypto (dev-test-page/gh-crypto.js) must match the frontend contract
 * exactly: same proof for the same password, envelopes readable both ways, a working company copy,
 * and a full sign-up / sign-in / recovery against the real API.
 */
import { constants, generateKeyPairSync, privateDecrypt, randomBytes } from 'crypto';
import { join } from 'path';
import request from 'supertest';
import * as clientRef from './helpers/client-crypto';
import { api, startHarness } from './helpers/harness';
import { SoftAuthenticator } from './helpers/soft-authenticator';

// eslint-disable-next-line @typescript-eslint/no-require-imports
(globalThis as Record<string, unknown>).hashwasm = require('hash-wasm');
// eslint-disable-next-line @typescript-eslint/no-require-imports
require(join(__dirname, '..', 'dev-test-page', 'gh-crypto.js'));
const GH = (globalThis as Record<string, any>).GH;
const KDF = clientRef.KDF;

describe('browser crypto matches the contract', () => {
  it('derives the same proof and wrap key as the reference for the same password and salt', async () => {
    const salt = randomBytes(16).toString('base64');
    const ref = await clientRef.passwordMaterial('correct horse battery staple', salt);
    const page = await GH.passwordMaterial('correct horse battery staple', salt, KDF);
    expect(page.authProof).toBe(ref.authProof);
    expect(Buffer.from(page.wrapKey).equals(ref.wrapKey)).toBe(true);
  });

  it('reads envelopes made by the reference, and the reference reads its envelopes', async () => {
    const key = randomBytes(32);
    expect(await GH.openText(new Uint8Array(key), clientRef.seal(key, 'from node'))).toBe('from node');
    expect(clientRef.open(key, await GH.seal(new Uint8Array(key), 'from browser')).toString()).toBe('from browser');
    await expect(GH.openText(new Uint8Array(randomBytes(32)), await GH.seal(new Uint8Array(key), 'x'))).rejects.toThrow();
  });

  it('makes a company copy the private key can open', async () => {
    const pair = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
    const vaultKey = new Uint8Array(randomBytes(32));
    const wrapped = await GH.companyWrap(pair.publicKey, vaultKey);
    const out = privateDecrypt({ key: pair.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(wrapped, 'base64'));
    expect(Buffer.from(vaultKey).equals(out)).toBe(true);
  });
});

describe('browser crypto against the real API', () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  beforeAll(async () => {
    h = await startHarness();
  });
  afterAll(async () => {
    await h?.close();
  });

  it('signs up, signs in and recovers using only the page crypto', async () => {
    const email = `page.${randomBytes(3).toString('hex')}@thebridge.com`;
    const browser = request.agent(h.app.getHttpServer());
    const config = (await browser.get(api('/config')).expect(200)).body;
    await browser.post(api('/signup/start')).send({ email, name: 'Page' }).expect(202);
    const token = h.lastLink(email);
    await browser.post(api('/signup/verify')).send({ token }).expect(200);

    const vaultKey = GH.randomBytes(32);
    const pw = await GH.passwordMaterial('page password 12345', null, config.kdfDefaults);
    const done = await browser
      .post(api('/signup/complete'))
      .send({ token, salt: pw.salt, kdfParams: pw.kdfParams, authProof: pw.authProof, wrappedKeyPw: await GH.seal(pw.wrapKey, vaultKey), wrappedKeyCompany: await GH.companyWrap(config.recoveryPublicKey, vaultKey) })
      .expect(201);

    // The passkey's PRF output (here: random bytes standing in for Windows Hello's) wraps the backup.
    const prfOutput = GH.randomBytes(32);
    const device = new SoftAuthenticator('localhost', 'http://localhost:5173');
    const o = await browser.post(api('/passkeys/register/options')).set('x-csrf-token', done.body.csrfToken).send({ deviceName: 'Windows Hello' }).expect(200);
    const r = await browser
      .post(api('/passkeys/register/verify'))
      .set('x-csrf-token', done.body.csrfToken)
      .send({ response: device.register(o.body), deviceName: 'Windows Hello', wrappedKeyPasskey: await GH.seal(await GH.passkeyWrapKey(prfOutput), vaultKey) })
      .expect(201);
    await browser.post(api('/vault/items')).set('x-csrf-token', r.body.csrfToken).send({ encryptedData: await GH.seal(vaultKey, '{"site":"Bank"}') }).expect(201);

    // sign in again with the page crypto
    const b2 = request.agent(h.app.getHttpServer());
    const pre = await b2.post(api('/auth/prelogin')).send({ email }).expect(200);
    const pw2 = await GH.passwordMaterial('page password 12345', pre.body.salt, pre.body.kdfParams);
    const s1 = await b2.post(api('/auth/password')).send({ email, authProof: pw2.authProof }).expect(200);
    const po = await b2.post(api('/auth/passkey/options')).set('x-csrf-token', s1.body.csrfToken).expect(200);
    const s2 = await b2.post(api('/auth/passkey')).set('x-csrf-token', s1.body.csrfToken).send({ response: device.assert(po.body) }).expect(200);
    const key2 = await GH.open(pw2.wrapKey, s2.body.vault.wrappedKeyPw);
    const items = (await b2.get(api('/vault/items')).expect(200)).body.items;
    expect(await GH.openText(key2, items[0].encryptedData)).toBe('{"site":"Bank"}');

    // Face ID recovery: the same PRF output opens the backup
    const ro = await b2.post(api('/recovery/passkey/options')).expect(200);
    const rv = await b2.post(api('/recovery/passkey/verify')).send({ response: device.assert(ro.body) }).expect(200);
    const recovered = await GH.open(await GH.passkeyWrapKey(prfOutput), rv.body.wrappedKeyPasskey);
    expect(Buffer.from(recovered).equals(Buffer.from(vaultKey))).toBe(true);
  });
});
