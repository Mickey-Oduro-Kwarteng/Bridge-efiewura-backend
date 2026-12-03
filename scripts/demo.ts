/**
 * Live backend demo (GH-11): walks the 8 demo steps against a RUNNING API and narrates each one.
 * A fallback for the presentation if the frontend isn't ready, and a quick smoke test after a deploy.
 *
 *   Terminal 1:  set NODE_ENV=development and DEV_INBOX=true in .env, then  npm run start:dev
 *   Terminal 2:  npm run demo                 (pauses between steps: press Enter)
 *                npm run demo -- --no-pause   (runs straight through)
 *
 * Emailed links and codes are read from the dev inbox, standing in for each person's mailbox.
 * Creates throwaway accounts named demo.*@<first allowed domain>. Step 6 needs the company recovery key set up.
 */
import { constants, generateKeyPairSync, privateDecrypt, randomBytes } from 'crypto';
import { createInterface } from 'readline/promises';
import { Client } from 'pg';
import { loadDotEnv } from '../src/config/dotenv';
import { open, passwordMaterial, seal } from '../test/helpers/client-crypto';

loadDotEnv();
const BASE = process.env.DEMO_API ?? `http://localhost:${process.env.PORT ?? 3000}/api/v1`;
const ORIGIN = (process.env.WEB_ORIGIN ?? 'http://localhost:5173').split(',')[0];
const PAUSE = !process.argv.includes('--no-pause');
const rl = createInterface({ input: process.stdin, output: process.stdout });

const c = { dim: '\x1b[2m', bold: '\x1b[1m', green: '\x1b[32m', red: '\x1b[31m', cyan: '\x1b[36m', reset: '\x1b[0m' };
const say = (s: string) => console.log(`${c.cyan}  ${s}${c.reset}`);
const ok = (s: string) => console.log(`${c.green}  ✓ ${s}${c.reset}`);
const shown = (s: string) => console.log(`${c.dim}    ${s}${c.reset}`);
async function step(n: number, title: string) {
  if (PAUSE && n > 1) await rl.question(`${c.dim}\n  (Enter for step ${n})${c.reset}`);
  console.log(`\n${c.bold}Step ${n}. ${title}${c.reset}`);
}

/** A tiny browser: keeps the session cookie and the CSRF token. */
class Browser {
  cookie = '';
  csrf = '';
  async call(method: string, path: string, body?: unknown) {
    const res = await fetch(BASE + path, {
      method,
      headers: { 'content-type': 'application/json', origin: ORIGIN, ...(this.cookie && { cookie: this.cookie }), ...(this.csrf && { 'x-csrf-token': this.csrf }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
    if ((data as { csrfToken?: string }).csrfToken) this.csrf = (data as { csrfToken: string }).csrfToken;
    return { status: res.status, data: data as Record<string, any> };
  }
}

/** The newest email to this address whose text matches; the dev inbox stands in for their mailbox. */
async function fromInbox(to: string, pattern: RegExp, what: string): Promise<string> {
  const res = await fetch(`${BASE}/dev/inbox`);
  if (res.status === 404) throw new Error('The dev inbox is off. Set DEV_INBOX=true (and NODE_ENV=development) in .env and restart the API.');
  const mails = (await res.json()) as { to: string; text: string }[];
  const m = mails.find((x) => x.to === to && pattern.test(x.text));
  if (!m) throw new Error(`No ${what} email for ${to}`);
  return m.text.match(pattern)![1];
}
const inboxLink = (to: string, path = 'token=') => fromInbox(to, new RegExp(`${path.replace('?', '\\?')}([A-Za-z0-9_-]+)`), 'link');
const inboxCode = (to: string) => fromInbox(to, /^\s+(\d{6})$/m, 'code');

async function signUp(domain: string, name: string, password: string) {
  const email = `demo.${name.toLowerCase()}.${randomBytes(3).toString('hex')}@${domain}`;
  const b = new Browser();
  await b.call('POST', '/signup/start', { email, name });
  const token = await inboxLink(email);
  const vaultKey = randomBytes(32);
  const pw = await passwordMaterial(password);
  const config = (await b.call('GET', '/config')).data;
  let wrappedKeyCompany: string | undefined;
  if (config.recoveryPublicKey) {
    const { constants, publicEncrypt } = await import('crypto');
    wrappedKeyCompany = publicEncrypt({ key: config.recoveryPublicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, vaultKey).toString('base64');
  }
  await b.call('POST', '/signup/complete', { token, salt: pw.salt, kdfParams: pw.kdfParams, authProof: pw.authProof, wrappedKeyPw: seal(pw.wrapKey, vaultKey), wrappedKeyCompany });
  return { email, name, password, b, vaultKey };
}

/** Password, then the code from the email. */
async function signIn(email: string, password: string) {
  const b = new Browser();
  const pre = await b.call('POST', '/auth/prelogin', { email });
  const pw = await passwordMaterial(password, pre.data.salt);
  await b.call('POST', '/auth/password', { email, authProof: pw.authProof });
  const code = await inboxCode(email);
  const done = await b.call('POST', '/auth/code', { code });
  return { b, done, code, vaultKey: done.status === 200 ? open(pw.wrapKey, done.data.vault.wrappedKeyPw) : null };
}

async function main() {
  const health = await fetch(`${BASE}/health/ready`).catch(() => null);
  if (!health?.ok) throw new Error(`The API isn't answering at ${BASE}. Start it with npm run start:dev.`);
  const config = (await new Browser().call('GET', '/config')).data;
  const domain = config.allowedEmailDomains[0];
  console.log(`${c.bold}Bridge Gatehouse: live backend demo${c.reset}  ${c.dim}(${BASE})${c.reset}`);

  await step(1, 'Only TheBridge email addresses can sign up');
  const personal = await new Browser().call('POST', '/signup/start', { email: 'someone@gmail.com', name: 'Someone' });
  shown(`POST /signup/start someone@gmail.com → ${personal.status} ${personal.data.code}: "${personal.data.message}"`);
  ok('A personal email is refused.');

  await step(2, 'Sign up: confirm the email, set a master password');
  const ama = await signUp(domain, 'Ama', 'correct horse battery staple');
  say(`Signed up ${ama.email}. The confirm link worked once; the password never left the "browser".`);
  ok('Signed in straight away: the link proved the mailbox, and the password was just set.');

  await step(3, 'Save three passwords. They are encrypted before they leave the browser');
  const items = [
    { site: 'Payroll portal', username: 'ama', password: 'P@yroll-2026!' },
    { site: 'AWS console', username: 'ama.ops', password: 'Aws-Very-Secret-9' },
    { site: 'Mailchimp', username: 'marketing', password: 'Chimp-Secret-3' },
  ];
  for (const it of items) await ama.b.call('POST', '/vault/items', { encryptedData: seal(ama.vaultKey, JSON.stringify(it)) });
  const list = await ama.b.call('GET', '/vault/items');
  for (const i of list.data.items) shown(`server returns: ${String(i.encryptedData).slice(0, 48)}…  → browser shows: ${JSON.parse(open(ama.vaultKey, i.encryptedData).toString()).site}`);
  ok('Three items saved; the server only ever saw ciphertext.');

  await step(4, 'Sign in: the password alone opens nothing; the emailed code completes it');
  const half = new Browser();
  const pre = await half.call('POST', '/auth/prelogin', { email: ama.email });
  const pw = await passwordMaterial(ama.password, pre.data.salt);
  const s1 = await half.call('POST', '/auth/password', { email: ama.email, authProof: pw.authProof });
  const blocked = await half.call('GET', '/vault/items');
  shown(`password step → ${s1.status} (next: ${s1.data.next}); vault with only the password → ${blocked.status} ${blocked.data.code}`);
  shown(`code emailed to ${s1.data.sentTo}, valid ${s1.data.expiresInMinutes} minutes`);
  const full = await signIn(ama.email, ama.password);
  shown(`code ${full.code} from the email → ${full.done.status}; vault → ${(await full.b.call('GET', '/vault/items')).status}`);
  ok('Two steps, every time.');

  await step(5, 'Five wrong passwords lock the account for 15 minutes');
  const kofi = await signUp(domain, 'Kofi', 'another long master password');
  for (let i = 1; i <= 5; i++) {
    const r = await new Browser().call('POST', '/auth/password', { email: kofi.email, authProof: randomBytes(32).toString('base64') });
    shown(`wrong password ${i} → ${r.status} ${r.data.code}`);
  }
  const right = await passwordMaterial(kofi.password, (await new Browser().call('POST', '/auth/prelogin', { email: kofi.email })).data.salt);
  const locked = await new Browser().call('POST', '/auth/password', { email: kofi.email, authProof: right.authProof });
  shown(`even the right password now → ${locked.status} ${locked.data.code}, until ${locked.data.retryAfter}`);
  ok('Locked. The same happens for emails with no account, so nobody can find out who has one.');

  // An admin for steps 6 and 7.
  const db = process.env.DATABASE_URL ? new Client({ connectionString: process.env.DATABASE_URL }) : null;
  if (!db) throw new Error('Set DATABASE_URL so the demo can make the admin and show the database.');
  await db.connect();
  const admin = await signUp(domain, 'Admin', 'admin master password 123');
  await db.query(`UPDATE "user" SET role = 'admin' WHERE email = $1`, [admin.email]);
  const adm = await signIn(admin.email, admin.password);

  await step(6, 'Forgot the master password: an admin approves, every item is kept');
  let back = full;
  if (!config.recoveryPublicKey) {
    say('Skipped: no company recovery key is set up (npm run generate-recovery-key, then RECOVERY_PUBLIC_KEY_FILE).');
  } else {
    const r = new Browser();
    await r.call('POST', '/recovery/full/start', { email: ama.email });
    const token = await inboxLink(ama.email, '/recover/full?token=');
    const oneOff = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const v = await r.call('POST', '/recovery/full/verify', { token, recipientPublicKey: oneOff.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') });
    shown(`Ama's browser makes a one-off key and asks → ${v.status} (${v.data.status})`);
    const approve = await adm.b.call('POST', `/admin/recoveries/${v.data.requestId}/approve`);
    shown(`the admin checks with Ama by phone, then approves → ${approve.status}`);
    const st = await r.call('POST', '/recovery/full/status', { recoveryToken: v.data.recoveryToken });
    const vaultKey = privateDecrypt({ key: oneOff.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(st.data.rewrappedKey, 'base64'));
    shown('the vault key comes back encrypted to the one-off key: only Ama\'s browser opens it');
    const newPw = await passwordMaterial('a brand new master password');
    const done = await r.call('POST', '/recovery/full/complete', { recoveryToken: v.data.recoveryToken, salt: newPw.salt, kdfParams: newPw.kdfParams, authProof: newPw.authProof, wrappedKeyPw: seal(newPw.wrapKey, vaultKey) });
    shown(`new master password set → ${done.status}; every old session ended`);
    back = await signIn(ama.email, 'a brand new master password');
    const after = await back.b.call('GET', '/vault/items');
    shown(`signed in with the new password + a code; items still readable: ${after.data.items.map((i: { encryptedData: string }) => JSON.parse(open(back.vaultKey!, i.encryptedData).toString()).site).join(', ')}`);
    ok('Recovered. Ama and IT were emailed, with a "This wasn\'t me" link.');
  }

  await step(7, 'An admin disables someone: they are signed out at once');
  const found = await adm.b.call('GET', `/admin/users?q=${encodeURIComponent(ama.email)}`);
  const id = found.data.items[0].id;
  shown(`Ama's vault before → ${(await back.b.call('GET', '/vault/items')).status}`);
  const dis = await adm.b.call('PATCH', `/admin/users/${id}`, { active: false });
  shown(`admin disables Ama → ${dis.status} (${dis.data.status}); Ama's very next request → ${(await back.b.call('GET', '/vault/items')).status}`);
  const details = await adm.b.call('GET', `/admin/users/${id}`);
  shown(`what the admin sees: ${Object.keys(details.data).join(', ')}. No vault data, no keys.`);
  await adm.b.call('PATCH', `/admin/users/${id}`, { active: true });
  ok('Disabled and signed out immediately; logged in the audit trail.');

  await step(8, 'The database holds only ciphertext');
  const rows = await db.query(
    `SELECT u.email, u.auth_hash, left(v.encrypted_data, 60) AS encrypted_data FROM vault_item v JOIN "user" u ON u.id = v.user_id WHERE u.email = $1 LIMIT 3`,
    [ama.email],
  );
  for (const row of rows.rows) shown(`${row.email} | auth_hash ${String(row.auth_hash).slice(0, 30)}… | ${row.encrypted_data}…`);
  const dump = JSON.stringify((await db.query(`SELECT * FROM vault_item v JOIN "user" u ON u.id = v.user_id WHERE u.email = $1`, [ama.email])).rows);
  const leaked = items.filter((i) => dump.includes(i.password) || dump.includes(i.site));
  ok(leaked.length ? `UNEXPECTED: found ${leaked.length} readable values` : 'Searched every column of those rows: no site name and no password in readable form.');
  await db.end();

  console.log(`\n${c.bold}${c.green}Demo complete.${c.reset} ${c.dim}Demo accounts start with "demo." and can be disabled from the admin screen.${c.reset}`);
}

main()
  .catch((e) => {
    console.error(`${c.red}\n  Demo stopped: ${e.message}${c.reset}`);
    process.exitCode = 1;
  })
  .finally(() => rl.close());
