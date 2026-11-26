/** Typed view of environment variables. Secrets only ever come from the environment. */
export interface AppConfig {
  env: string;
  port: number;
  databaseUrl: string;
  allowedDomains: string[];
  rpId: string;
  rpName: string;
  origins: string[];
  serverSecret: string;
  cookieSecure: boolean;
  smtpHost?: string;
  smtpPort: number;
  mailFrom: string;
  itAlertEmail: string;
  inboxDir: string;
  recoveryPublicKeyPem: string | null;
  // Security rules (SR-06, SR-07, SR-02). Settings table can override in the follow-up.
  lockout: { maxAttempts: number; minutes: number };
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

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const serverSecret = env.SERVER_SECRET ?? '';
  if (serverSecret.length < 32) {
    throw new Error('SERVER_SECRET must be set to at least 32 characters');
  }
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL must be set');
  return {
    env: nodeEnv,
    port: Number(env.PORT ?? 3000),
    databaseUrl: env.DATABASE_URL,
    allowedDomains: list(env.ALLOWED_EMAIL_DOMAINS, 'thebridge.com'),
    rpId: env.RP_ID ?? 'localhost',
    rpName: env.RP_NAME ?? 'Bridge Gatehouse',
    origins: list(env.WEB_ORIGIN, 'http://localhost:5173'),
    serverSecret,
    cookieSecure: nodeEnv === 'production' ? true : env.COOKIE_SECURE === 'true',
    smtpHost: env.SMTP_HOST || undefined,
    smtpPort: Number(env.SMTP_PORT ?? 1025),
    mailFrom: env.MAIL_FROM ?? 'Bridge Gatehouse <no-reply@thebridge.com>',
    itAlertEmail: env.IT_ALERT_EMAIL ?? 'it@thebridge.com',
    inboxDir: env.INBOX_DIR ?? 'var/inbox',
    recoveryPublicKeyPem: env.RECOVERY_PUBLIC_KEY_PEM || null,
    lockout: { maxAttempts: 5, minutes: 15 },
    idleTimeoutMinutes: 10,
    partialSessionMinutes: 5,
    fullSessionHours: 12,
    emailLinkMinutes: 15,
    recoveryTokenMinutes: 10,
    // Agreed at the start of day 1; the browser must use these exact values.
    kdfDefaults: { algorithm: 'argon2id', memoryKiB: 65536, iterations: 3, parallelism: 1 },
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');
