/** Unit tests that need no database: configuration safety (S1, S2, O2) and the Argon2 limiter (SC1). */
import { loadConfig } from '../src/config/app-config';
import { Limiter, LimiterFullError } from '../src/common/limiter';

const base = { DATABASE_URL: 'postgresql://x', SERVER_SECRET: 's'.repeat(40), SMTP_HOST: 'smtp.example' };

describe('configuration (S1, S2, O2)', () => {
  it('refuses to start without NODE_ENV instead of falling back to development', () => {
    expect(() => loadConfig({ ...base })).toThrow(/NODE_ENV must be set/);
    expect(() => loadConfig({ ...base, NODE_ENV: 'staging' })).toThrow(/NODE_ENV must be set/);
  });

  it('keeps the dev inbox off unless DEV_INBOX=true, and never allows it in production', () => {
    expect(loadConfig({ ...base, NODE_ENV: 'development' }).devInbox).toBe(false);
    expect(loadConfig({ ...base, NODE_ENV: 'development', DEV_INBOX: 'true' }).devInbox).toBe(true);
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', DEV_INBOX: 'true', WEB_ORIGIN: 'https://g.example' })).toThrow(/DEV_INBOX/);
  });

  it('is locked down in production: secure cookies, no Swagger, https origins, no auto-migrations', () => {
    const c = loadConfig({ ...base, NODE_ENV: 'production', WEB_ORIGIN: 'https://g.example', COOKIE_SECURE: 'false', SWAGGER: 'true' });
    expect(c.cookieSecure).toBe(true);
    expect(c.swagger).toBe(false);
    expect(c.runMigrationsOnBoot).toBe(false);
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', WEB_ORIGIN: 'http://g.example' })).toThrow(/https/);
  });

  it('refuses production without a real email service (security alerts must arrive)', () => {
    const { SMTP_HOST: _omit, ...noMail } = base;
    expect(() => loadConfig({ ...noMail, NODE_ENV: 'production', WEB_ORIGIN: 'https://g.example' })).toThrow(/RESEND_API_KEY or SMTP_HOST/);
    expect(loadConfig({ ...noMail, NODE_ENV: 'production', WEB_ORIGIN: 'https://g.example', RESEND_API_KEY: 're_x' }).resendApiKey).toBe('re_x');
  });

  it('serves the local test page only when asked, never in production, and accepts its origin for passkeys', () => {
    expect(loadConfig({ ...base, NODE_ENV: 'development' }).devTestPage).toBe(false);
    const dev = loadConfig({ ...base, NODE_ENV: 'development', DEV_TEST_PAGE: 'true', PORT: '3000' });
    expect(dev.devTestPage).toBe(true);
    expect(dev.origins).toEqual(['http://localhost:5173', 'http://localhost:3000']);
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', DEV_TEST_PAGE: 'true', WEB_ORIGIN: 'https://g.example' })).toThrow(/DEV_TEST_PAGE/);
  });

  it('ignores X-Forwarded-For unless TRUST_PROXY names the proxies', () => {
    expect(loadConfig({ ...base, NODE_ENV: 'development' }).trustProxy).toBe(false);
    expect(loadConfig({ ...base, NODE_ENV: 'development', TRUST_PROXY: '1' }).trustProxy).toBe(1);
    expect(loadConfig({ ...base, NODE_ENV: 'development', TRUST_PROXY: 'loopback' }).trustProxy).toBe('loopback');
    expect(() => loadConfig({ ...base, NODE_ENV: 'development', TRUST_PROXY: 'true' })).toThrow(/TRUST_PROXY/);
  });
});

describe('Limiter (SC1)', () => {
  const later = () => {
    let done!: () => void;
    const p = new Promise<void>((r) => (done = r));
    return { p, done };
  };

  it('runs at most N at once, queues up to M, and refuses the rest at once', async () => {
    const limiter = new Limiter(2, 1);
    const gates = [later(), later(), later()];
    const running = gates.map((g) => limiter.run(() => g.p));
    expect(limiter.stats).toEqual({ running: 2, waiting: 1 });
    await expect(limiter.run(async () => 'x')).rejects.toBeInstanceOf(LimiterFullError);
    gates.forEach((g) => g.done());
    await Promise.all(running);
    expect(limiter.stats).toEqual({ running: 0, waiting: 0 });
    await expect(limiter.run(async () => 'ok')).resolves.toBe('ok');
  });

  it('frees the slot when a task throws', async () => {
    const limiter = new Limiter(1, 0);
    await expect(limiter.run(async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    await expect(limiter.run(async () => 'ok')).resolves.toBe('ok');
  });
});
