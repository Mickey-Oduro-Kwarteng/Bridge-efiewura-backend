/** GH-05: per-IP rate limits really answer 429 (the other suites run with them switched off). */
import { api, startHarness } from './helpers/harness';

let h: Awaited<ReturnType<typeof startHarness>>;
beforeAll(async () => {
  h = await startHarness({ RATE_LIMIT: 'true' });
});
afterAll(async () => {
  await h?.close();
});

it('allows 10 sign-up starts a minute from one IP, then answers 429', async () => {
  const codes: number[] = [];
  for (let i = 0; i < 12; i++) {
    const r = await h.http().post(api('/signup/start')).send({ email: `rl${i}@gmail.com`, name: 'x' });
    codes.push(r.status);
  }
  expect(codes.slice(0, 10).every((c) => c === 400)).toBe(true); // personal emails: refused, but counted
  expect(codes.slice(10)).toEqual([429, 429]);
});

it('limits the password step to 10 a minute per IP', async () => {
  const codes: number[] = [];
  for (let i = 0; i < 11; i++) {
    const r = await h.http().post(api('/auth/password')).send({ email: `nobody${i}@thebridge.com`, authProof: Buffer.alloc(32, i).toString('base64') });
    codes.push(r.status);
  }
  expect(codes[10]).toBe(429);
});

it('ignores a faked X-Forwarded-For, so changing it does not reset the limit', async () => {
  const r = await h.http().post(api('/auth/password')).set('X-Forwarded-For', '9.9.9.9').send({ email: 'x@thebridge.com', authProof: Buffer.alloc(32).toString('base64') });
  expect(r.status).toBe(429);
});

it('never limits the health checks', async () => {
  for (let i = 0; i < 30; i++) await h.http().get(api('/health/live')).expect(200);
});
