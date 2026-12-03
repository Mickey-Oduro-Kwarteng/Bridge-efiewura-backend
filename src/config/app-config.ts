import { readFileSync } from 'fs';
import { availableParallelism } from 'os';

/** Typed view of environment variables. Secrets only ever come from the environment. */
export type AppEnv = 'development' | 'test' | 'production';

export interface AppConfig {
  env: AppEnv;
  port: number;
  databaseUrl: string;
  /** O2: run migrations at boot. Off by default in production; run `npm run migration:run` as a release step. */
  runMigrationsOnBoot: boolean;
  /** Per-IP rate limits. On everywhere except the automated tests, unless RATE_LIMIT says otherwise. */
  rateLimit: boolean;
  /** S2: Express "trust proxy". false unless TRUST_PROXY is set, so X-Forwarded-For is ignored. */
  trustProxy: boolean | number | string;
  allowedDomains: string[];
  origins: string[];
  serverSecret: string;
  cookieSecure: boolean;
  /** S1: Swagger is served only in development and test. */
  swagger: boolean;
  /** S1: the local test inbox (/dev/inbox and in-memory copies of mail). Needs DEV_INBOX=true; never in production. */
  devInbox: boolean;
  /** Local test page at /dev-test/ (DEV_TEST_PAGE=true). Development only; refused in production. */
  devTestPage: boolean;
  logLevel: string;
  /** GH-17: real email through Resend when set; otherwise SMTP, otherwise the local inbox folder. */
  resendApiKey?: string;
  smtpHost?: string;
  smtpPort: number;
  mailFrom: string;
  itAlertEmail: string;
  inboxDir: string;
  recoveryPublicKeyPem: string | null;
  /** GH-16: the separate recovery-key service (internal network only) and the token the API uses to call it. */
  recoveryService: { url: string | null; token: string | null };
  /** How long a full-recovery request waits for an admin before it expires. */
  fullRecoveryHours: number;
  // Security rules (SR-06, SR-07, SR-02). Settings table can override in the follow-up.
  lockout: { maxAttempts: number; minutes: number };
  /** Separate recovery lockout. Unused since codes replaced Face ID recovery. */
  recoveryLockout: { maxAttempts: number; minutes: number };
  /** S5: sign-up emails per address. */
  signupMail: { perMinute: number; perDay: number };
  /** S7: per-user vault quota. */
  vaultQuota: { maxItems: number; maxBytes: number };
  /** SC1: Argon2id checks that may run at once, and how many may wait before the API answers 503. */
  argon2: { maxConcurrent: number; maxQueue: number };
  idleTimeoutMinutes: number;
  partialSessionMinutes: number;
  fullSessionHours: number;
  emailLinkMinutes: number;
  recoveryTokenMinutes: number;
  kdfDefaults: { algorithm: 'argon2id'; memoryKiB: number; iterations: number; parallelism: number };
}

function list(v: string | undefined, fallback: string): string[] {
  return (v ?? fallback)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function int(v: string | undefined, fallback: number, name: string): number {
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a whole number`);
  return n;
}

function bool(v: string | undefined, fallback: boolean): boolean {
  if (v === undefined || v === '') return fallback;
  return ['1', 'true', 'yes'].includes(v.toLowerCase());
}

/** TRUST_PROXY: unset/false = off; a number = that many proxy hops; anything else is passed to Express as is. */
function trustProxy(v: string | undefined): boolean | number | string {
  if (!v || ['0', 'false', 'no'].includes(v.toLowerCase())) return false;
  if (/^\d+$/.test(v)) return Number(v);
  if (v.toLowerCase() === 'true') {
    throw new Error('TRUST_PROXY=true trusts every hop and lets clients fake their IP. Use the number of proxies (e.g. 1) or their addresses.');
  }
  return v;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  // S1: no silent default. A server started without NODE_ENV must not fall back to development behaviour.
  const nodeEnv = env.NODE_ENV as AppEnv | undefined;
  if (!nodeEnv || !['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be set to development, test or production');
  }
  const prod = nodeEnv === 'production';

  const serverSecret = env.SERVER_SECRET ?? '';
  if (serverSecret.length < 32) throw new Error('SERVER_SECRET must be set to at least 32 characters');
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL must be set');

  const devInbox = bool(env.DEV_INBOX, false);
  if (prod && devInbox) throw new Error('DEV_INBOX cannot be enabled in production: it exposes sign-up links');

  if (prod && !env.RESEND_API_KEY && !env.SMTP_HOST) {
    throw new Error('Production needs RESEND_API_KEY or SMTP_HOST: security alerts must reach people');
  }

  const devTestPage = bool(env.DEV_TEST_PAGE, false);
  if (prod && devTestPage) throw new Error('DEV_TEST_PAGE cannot be enabled in production');

  const origins = list(env.WEB_ORIGIN, 'http://localhost:5173');
  // The test page is served by the API itself, so the API's own origin is allowed too.
  if (devTestPage) {
    const self = `http://localhost:${int(env.PORT, 3000, 'PORT')}`;
    if (!origins.includes(self)) origins.push(self);
  }
  if (prod && origins.some((o) => !o.startsWith('https://'))) throw new Error('WEB_ORIGIN must use https in production');

  return {
    env: nodeEnv,
    port: int(env.PORT, 3000, 'PORT'),
    databaseUrl: env.DATABASE_URL,
    runMigrationsOnBoot: bool(env.RUN_MIGRATIONS, !prod),
    trustProxy: trustProxy(env.TRUST_PROXY),
    rateLimit: prod ? true : bool(env.RATE_LIMIT, nodeEnv !== 'test'),
    allowedDomains: list(env.ALLOWED_EMAIL_DOMAINS, 'thebridge.com'),
    origins,
    serverSecret,
    cookieSecure: prod ? true : bool(env.COOKIE_SECURE, false),
    swagger: !prod && bool(env.SWAGGER, true),
    devInbox,
    devTestPage,
    logLevel: env.LOG_LEVEL ?? (nodeEnv === 'test' ? 'silent' : 'info'),
    resendApiKey: env.RESEND_API_KEY || undefined,
    smtpHost: env.SMTP_HOST || undefined,
    smtpPort: int(env.SMTP_PORT, 1025, 'SMTP_PORT'),
    mailFrom: env.MAIL_FROM ?? 'Bridge Gatehouse <no-reply@thebridge.com>',
    itAlertEmail: env.IT_ALERT_EMAIL ?? 'it@thebridge.com',
    inboxDir: env.INBOX_DIR ?? 'var/inbox',
    recoveryPublicKeyPem: env.RECOVERY_PUBLIC_KEY_FILE
      ? readFileSync(env.RECOVERY_PUBLIC_KEY_FILE, 'utf8')
      : env.RECOVERY_PUBLIC_KEY_PEM
        ? env.RECOVERY_PUBLIC_KEY_PEM.replace(/\\n/g, '\n')
        : null,
    recoveryService: { url: env.RECOVERY_SERVICE_URL || null, token: env.RECOVERY_SERVICE_TOKEN || null },
    fullRecoveryHours: int(env.FULL_RECOVERY_HOURS, 48, 'FULL_RECOVERY_HOURS'),
    lockout: { maxAttempts: 5, minutes: 15 },
    recoveryLockout: { maxAttempts: 5, minutes: 15 },
    signupMail: { perMinute: int(env.SIGNUP_MAIL_PER_MINUTE, 1, 'SIGNUP_MAIL_PER_MINUTE'), perDay: int(env.SIGNUP_MAIL_PER_DAY, 5, 'SIGNUP_MAIL_PER_DAY') },
    vaultQuota: { maxItems: int(env.VAULT_MAX_ITEMS, 5000, 'VAULT_MAX_ITEMS'), maxBytes: int(env.VAULT_MAX_BYTES, 20_000_000, 'VAULT_MAX_BYTES') },
    // Leave one core for everything else: Argon2 on every core starves vault reads during a flood.
    argon2: { maxConcurrent: int(env.ARGON2_MAX_CONCURRENT, Math.max(1, availableParallelism() - 1), 'ARGON2_MAX_CONCURRENT') || 1, maxQueue: int(env.ARGON2_MAX_QUEUE, 16, 'ARGON2_MAX_QUEUE') },
    idleTimeoutMinutes: 10,
    // Password checked, waiting for the emailed code: as long as the code itself lasts.
    partialSessionMinutes: 10,
    fullSessionHours: 12,
    emailLinkMinutes: 15,
    recoveryTokenMinutes: 10,
    // Agreed at the start of day 1; the browser must use these exact values.
    kdfDefaults: { algorithm: 'argon2id', memoryKiB: 65536, iterations: 3, parallelism: 1 },
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');
