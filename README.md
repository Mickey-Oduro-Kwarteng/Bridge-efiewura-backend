# Bridge Gatehouse – backend

Web password vault for TheBridge staff. NestJS + PostgreSQL + TypeORM, Argon2id, emailed one-time codes as the second factor.
Vaults are encrypted in the browser; the server only ever stores ciphertext and cannot read anyone's passwords.

Covers all backend tickets GH-01 to GH-20: sign-up, two-step sign-in (password + emailed code), sessions, lockout, vault with trash,
emailed-code step-up, password change, activity log, admin-approved recovery with the company key, security alerts with
"This wasn't me", admin (staff, audit log, settings, recovery approvals), Docker, CI and encrypted backups.

## Code layout (MVC)

```
src/
  models/        M: one file per database table (TypeORM entities), plus small domain rules (trash retention, activity events)
  views/         V: what each endpoint returns: Swagger schema classes + builder functions that make them from models
  controllers/   C: HTTP only: read the request, call one service, return a view; set or clear the session cookie
  services/      business rules and all database access; one per feature, plus shared ones (sessions, lockout, mail, codes...)
  dtos/          what each endpoint accepts, validated before a controller runs
  common/        guards, errors, request context, session cookie, Swagger error docs, small helpers
  config/  migrations/  recovery-key-service/
```

Rules that keep it that way:

- Controllers never touch the database or business rules; services never touch Express (`req`/`res`).
  A controller passes `@Ctx()` (IP and browser) to a service, and sets the cookie from the session the service returns.
- Services return models and plain values; controllers turn them into responses with a view builder.
  Never return a model straight from a controller: views pick the fields, so hashes, salts and keys can't leak.
- Errors are thrown from services as `AppError` with a stable `code` (see `common/api-docs.ts` for the list).

A new endpoint: DTO in `dtos/`, logic in a service, response schema + builder in `views/`, a thin method in a controller.

## Setup

Needs Node 20+ and PostgreSQL 13+.

```bash
npm install
cp .env.example .env          # then set SERVER_SECRET to 32+ random characters
createdb gatehouse            # or: psql -c "create database gatehouse"
npm run start:dev             # runs migrations on boot
```

- API: http://localhost:3000/api/v1
- Swagger: http://localhost:3000/api/docs (development and test only)
- Health: `GET /api/v1/health/live` (process up) and `GET /api/v1/health/ready` (database reachable; 503 when not)

`NODE_ENV` is required. The app refuses to start without it, so a server can never fall back to development behaviour by accident.

## Deploying (release steps)

1. `npm ci && npm run build`
2. `NODE_ENV=production npm run migration:run`: run this once per release, before starting the new version. Migrations do **not** run on boot in production, so two instances starting together can't race.
3. Start with `NODE_ENV=production node dist/main.js`. Set `TRUST_PROXY` to the number of proxies in front (usually `1`), and `WEB_ORIGIN` to the https frontend URL.
4. Point the load balancer's health check at `/api/v1/health/ready`.

Logs are JSON, one line per request, each with a request ID that is also returned in the `x-request-id` response header. Cookies, CSRF tokens and request bodies are never logged. Security events (sign-in failures, lockouts, recoveries, admin actions) are logged by user ID.

Make yourself an admin after signing up:

```bash
npm run make-admin -- you@thebridge.com
```

## Environment variables

| Variable | What it is |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `ALLOWED_EMAIL_DOMAINS` | Comma-separated domains allowed to sign up (SR-01) |
| `WEB_ORIGIN` | Frontend origin(s), comma-separated. Used for CORS and email links (the first one) |
| `SERVER_SECRET` | 32+ chars. Makes fake prelogin salts for unknown emails |
| `COOKIE_SECURE` | `true` behind HTTPS (forced on in production) |
| `NODE_ENV` | **Required.** `development`, `test` or `production` |
| `TRUST_PROXY` | Number of proxies in front (e.g. `1`). Empty = ignore `X-Forwarded-For` |
| `RUN_MIGRATIONS` | Run migrations on boot. Default true in development, false in production |
| `LOG_LEVEL` | JSON log level, default `info` |
| `DEV_INBOX` | `true` serves `/dev/inbox` locally. Refused in production |
| `VAULT_MAX_ITEMS` / `VAULT_MAX_BYTES` | Vault quota per person (default 5,000 items / 20 MB) |
| `SIGNUP_MAIL_PER_MINUTE` / `SIGNUP_MAIL_PER_DAY` | Sign-up emails per address (default 1 / 5) |
| `RATE_LIMIT` | Per-IP rate limits. Always on in production; off by default only in tests |
| `RESEND_API_KEY` | Real email through Resend (production needs this or `SMTP_HOST`) |
| `RECOVERY_PUBLIC_KEY_PEM` / `RECOVERY_SERVICE_URL` / `RECOVERY_SERVICE_TOKEN` | Full recovery: see "Recovery-key service" |
| `RECOVERY_MAX_REWRAPS_PER_HOUR` | Recovery-key service only: most rewraps in any hour (default 10) |
| `ARGON2_MAX_CONCURRENT` / `ARGON2_MAX_QUEUE` | Argon2 checks at once (default cores − 1) and queue length (16) before sign-in answers 503 |
| `SMTP_HOST` / `SMTP_PORT` | Leave empty to write mail to `var/inbox/*.eml`, or point at Mailpit |
| `MAIL_FROM`, `IT_ALERT_EMAIL` | Sender, and where recovery alerts to IT go |
| `RECOVERY_PUBLIC_KEY_PEM` | Company recovery public key served by `/config` (follow-up GH-16) |

## Local test inbox

No real email service yet (follow-up). Either:

- leave `SMTP_HOST` empty: emails land in `var/inbox/` as `.eml` files. With `DEV_INBOX=true`, `GET /api/v1/dev/inbox` also shows the last 20, or
- run Mailpit: `docker run -p 1025:1025 -p 8025:8025 axllent/mailpit`, set `SMTP_HOST=localhost`, open http://localhost:8025.

## Local test page

There's no frontend yet, so the backend can serve a small test page that does exactly what the frontend will:
Argon2id and encryption in the browser, sign-in with the emailed code, step-up, and admin-approved recovery.

1. In `.env`: `NODE_ENV=development`, `DEV_INBOX=true`, `DEV_TEST_PAGE=true`.
2. `npm install`, then `npm run start:dev`.
3. Open **http://localhost:3000/dev-test/**.
4. Work through the sections in order. The log on the right shows every request and answer.

With `DEV_INBOX=true` the page reads emailed links and codes from the dev inbox and fills them in, standing in for
your mailbox. Without it, it asks you to paste them. To try recovery, set up a company recovery key (see below) and a second
account made admin: one admin approves another person's recovery, never their own.

The page is off unless `DEV_TEST_PAGE=true`, and production refuses to start with it on. Secrets stay in the page's memory:
reloading it keeps you signed in but locks the vault, so sign in again.

## Tests

```bash
createdb gatehouse_test
DATABASE_URL_TEST=postgresql://gatehouse:gatehouse@localhost:5432/gatehouse_test npm test
```

98 tests (`npm test` deletes everything in the test database first, so never point it at your real one):

- `test/unit.spec.ts`, `test/unit-services.spec.ts`: no database. Configuration safety, the Argon2 limiter, the browser crypto
  reference (key derivation, encryption round trips, tamper detection), password proofs, lockout, Resend, settings, recovery-key input checks.
- `test/gatehouse.e2e.spec.ts`: the day-3 demo against a real database. Sign-up, two-step sign-in, emailed codes (once only,
  per session, expiry, tries, resend limits), lockout, CSRF, sessions, vault, admin, and the review fixes.
- `test/tickets.e2e.spec.ts`: GH-07 and GH-12 to GH-19 against a real database and a real recovery-key service. Profile,
  emailed-code step-up, password change (including adding a missing company copy), sessions, trash, activity,
  "This wasn't me", admin audit/settings, full recovery, the recovery-key service's hourly limit.
- `test/rate-limit.e2e.spec.ts`: switches rate limits on (`RATE_LIMIT=true`) and proves they answer 429.
- `test/dev-page-crypto.spec.ts`: the test page's browser crypto gives exactly the same results as the reference, and
  signs up, signs in and recovers against the real API.

## Demo

`docs/DEMO.md` is the presenter's script: setup, the eight steps with what to say, and likely questions.
`npm run demo` runs the same eight steps against the running API and prints each result. It needs `DEV_INBOX=true`
and `NODE_ENV=development`. It's the backup plan if the frontend isn't ready, and a quick smoke test after a deploy.

## How the crypto fits together (frontend contract)

`test/helpers/client-crypto.ts` is the reference for what the browser does:

```
masterKey  = Argon2id(password, salt, kdfParams)        # kdfParams from GET /config; server refuses weaker ones
authProof  = HKDF-SHA256(masterKey, "gatehouse-auth")   # 32 bytes, base64 → sent to the server
wrapKey    = HKDF-SHA256(masterKey, "gatehouse-wrap")   # never leaves the browser
vaultKey   = 32 random bytes, made once at sign-up
wrappedKeyPw      = AES-256-GCM(wrapKey, vaultKey)
wrappedKeyCompany = RSA-OAEP-SHA256(company public key, vaultKey)    # for admin-approved recovery
item.encryptedData = AES-256-GCM(vaultKey, JSON{site,url,username,password,notes})
envelope format: "v1.<iv base64url>.<ciphertext+tag base64url>"
```

The server hashes `authProof` again with Argon2id before storing it (SR-03).
Password rules (12+ chars, not containing name/email, not common words) are checked in the browser, since the password
never reaches the server.

## Flows

**Sign-up:** `POST /signup/start` → email link → `POST /signup/verify` → `POST /signup/complete` (full session: the link
proved the mailbox, the password was just set). When a company recovery key is set up, `/signup/complete` must include
`wrappedKeyCompany`: the vault key encrypted with RSA-OAEP (SHA-256) to the public key from `GET /config`.

**Sign-in:** `POST /auth/prelogin` (salt) → `POST /auth/password` (partial session; a 6-digit code is emailed) →
`POST /auth/code` (full session + `wrappedKeyPw`). `POST /auth/code/resend` sends a new code; the old one stops working.

**Emailed codes:** 6 digits, valid 10 minutes, work once, only for the session and purpose they were sent for (a sign-in code
can't confirm a step-up), and die after 5 wrong tries. Only an HMAC is stored. Wrong codes count toward the sign-in lockout;
when it locks, the session ends. A new code needs a 30-second wait (`429 OTP_COOLDOWN`), and one sign-in gets at most 5 codes
an hour (`429 OTP_LIMIT`). Every code email carries a "This wasn't me" link: getting a code you didn't ask for means someone
has your password.

**Step-up (SR-09):** signing in (or signing up) counts as a fresh check for 5 minutes. After that, sensitive actions answer
`403 STEP_UP_REQUIRED`: do `POST /account/step-up/send` → `POST /account/step-up/verify` (the emailed code), then retry.
Needed for: changing the master password, every admin change, and approving recoveries.

**Account:** `POST /account/password` (current proof + new material; other sessions end), `GET /account/sessions`,
`DELETE /account/sessions/:id`, `GET /account/activity`.

**Vault trash:** `DELETE /vault/items/:id` moves to the trash; `GET /vault/trash`, `POST /vault/items/:id/restore`,
`DELETE /vault/trash/:id`. Items are wiped 30 days after deletion.

**Forgotten master password (full recovery):** `/recovery/full/start` (email link) → `/recovery/full/verify` (link + a one-off
RSA public key made in the browser) → an admin approves → `/recovery/full/status` (returns the vault key encrypted to the
one-off key) → `/recovery/full/complete` (new password; every session ends) → sign in again with the new password and a code.
Every item is kept. Without a company recovery key, a forgotten master password means the vault can't be opened.

Every recovery and password change, and every emailed code, gives the staff member a "This wasn't me" link
(`POST /security/not-me`), which signs them out everywhere and tells IT. Recoveries are also copied to IT.

**Admin:** `/admin/users` (list, details, disable/enable, role, unlock, sign out everywhere), `/admin/audit` (filter by person,
event and dates), `/admin/settings` (allowed email domains, idle timeout, lockout rules; used live),
`/admin/recoveries` (list, approve, reject; never your own).

Every changing request needs the `x-csrf-token` header (token comes back from each sign-in step and `GET /auth/session`).
Session cookie `gh_session` is HttpOnly, SameSite=Strict, Secure in production. Swagger lists every response shape and error code.

## Recovery-key service (full recovery)

A separate process, `dist/recovery-key-service/main.js`, holds the company recovery **private** key. The API never has it. It
only re-encrypts a vault key from its company copy to a one-off public key made in the staff member's browser, and only when
the API asks with `RECOVERY_SERVICE_TOKEN`. The API asks only after an admin approves (with a fresh emailed-code check, never for their own account).

1. Once, on a trusted machine: `npm run recovery-key:generate -- ./secrets`. Back up `secrets/recovery-private.pem` offline
   (for example, printed and in a safe). Losing it makes full recovery impossible; leaking it lets whoever has it, *together
   with the database*, open vaults.
2. API settings: `RECOVERY_PUBLIC_KEY_PEM` (contents of `recovery-public.pem`), `RECOVERY_SERVICE_URL`, `RECOVERY_SERVICE_TOKEN`.
3. Service settings: `RECOVERY_PRIVATE_KEY_FILE`, `RECOVERY_SERVICE_TOKEN`, `RECOVERY_SERVICE_PORT` (4100),
   `RECOVERY_SERVICE_HOST` (127.0.0.1). Never publish its port. In `docker-compose.yml` it sits on an internal-only network.

Accounts created before the key was set up have no company copy and can't use full recovery until they add one.
`GET /account` returns `needsCompanyCopy: true` for them. The frontend should then ask them to change their password, and
send `wrappedKeyCompany` with `POST /account/password`, which requires it in that case. An existing copy is never replaced.

**Remaining risk, and what limits it.** Approval is enforced by the API, not inside the recovery-key service. Someone
who fully took over the API server *and* had the service token could ask the service to re-encrypt a vault key to a key
of their own, without an admin approving. That's why:

- the service sits on an internal-only network with no published port, and needs a 32+ character token;
- it re-encrypts at most `RECOVERY_MAX_REWRAPS_PER_HOUR` (default 10) keys in any hour and answers 429 after that, so a
  takeover can't drain every vault quickly;
- it logs every rewrap and every refusal as JSON (`"level":"alert"` when the hourly limit is hit). **Send those logs
  somewhere IT will see them**, and treat an alert as an incident;
- the API logs every approval in the audit trail, so each rewrap should match an `recovery.full_approved` entry.

Closing the gap completely would mean the service checking the approving admin's second factor itself. That's possible, but a
larger change, and only worth it if the risk assessment says so.

## Docker

```bash
cp .env.docker.example .env.docker      # fill it in (for a local try-out: NODE_ENV=development, SMTP_HOST=mailpit)
npm run recovery-key:generate -- ./secrets
docker compose up -d --build
```

This starts PostgreSQL (published on `127.0.0.1:5433`, so it doesn't clash with another Postgres on 5432), a one-off
`migrate` step, the API on port 3000, the recovery-key service (internal network only) and Mailpit (http://localhost:8025).

## HTTPS and deploying to a server

On any Linux server with Docker (a small VPS is enough) and a domain name pointing at it:

1. Copy the project, then `cp .env.docker.example .env.docker` and fill it in. Use `NODE_ENV=production`,
   `WEB_ORIGIN=https://<frontend domain>`, `TRUST_PROXY=1`, `RESEND_API_KEY`, the recovery key settings, and a long `SERVER_SECRET`.
2. Put the recovery private key in `secrets/recovery-private.pem` (and nowhere else on the server).
3. `DOMAIN=gatehouse.thebridge.com docker compose --profile https up -d --build`

Caddy answers on ports 80 and 443, gets and renews a Let's Encrypt certificate automatically, and forwards `/api/*` to the
API. The API itself only listens on `127.0.0.1:3000`. Without a real domain, `docker compose --profile https up` uses
`localhost` with Caddy's own local certificate, for trying it out.

Not done yet: choosing the host, the DNS record, and a first deploy. The Caddyfile hasn't been checked by Caddy itself
(I couldn't run Caddy in my workspace). Run `docker compose --profile https config` and watch `docker compose logs caddy` on the first start.

## Backups

Daily, encrypted with AES-256 (`openssl`, PBKDF2 with 200,000 iterations), kept 30 days in `backups/`:

- Windows: `$env:BACKUP_PASSPHRASE='…'; .\scripts\backup.ps1`. To schedule it, see the comment at the top of the script.
- Linux/macOS: `BACKUP_PASSPHRASE=… ./scripts/backup.sh` (cron line in the script).

Keep the passphrase in a password manager, not next to the backups. To restore into an empty database:

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in backups/gatehouse-….sql.gz.enc \
  | gunzip | docker compose exec -T db psql -U gatehouse -d gatehouse
```

Back up `secrets/recovery-private.pem` separately and offline. The database backups don't include it, and shouldn't.

## CI

`.github/workflows/ci.yml` runs on every push and pull request: typecheck, build, `npm audit` (production packages, high and
above), the full test suite against PostgreSQL 16, and a Docker build.

## Lockout rules

- Sign-in: 5 failures on either step (password or emailed code) lock sign-in for 15 minutes. Each attempt is reserved before it is checked, so parallel guesses can't get past the limit. Extra attempts already in flight get `429 TOO_MANY_ATTEMPTS`, unchecked.
- Sign-in answers `503 BUSY` when too many Argon2 checks are queued, instead of slowing everyone down.

## Changes from the scope doc

- TypeORM instead of Prisma (the scope allows either).
- The second factor is a 6-digit code emailed to the work address (decided 3 Dec), replacing Face ID passkeys. That removed
  `/passkeys/*`, Face ID recovery and lost-device recovery: a forgotten password is recovered with the company key, approved
  by an admin. Migration `EmailCodes` drops the `passkey` and `challenge` tables and adds `otp_code`; vaults are unaffected.
- Extra tables and columns: `otp_code` (emailed codes), `mail_send` (email cooldowns), `step_up_at` on `session`,
  `purged_at` on `vault_item`, and approval fields on `recovery_request`.
- Full recovery is approved by one admin (decided 27 Nov). The approving admin never sees the vault key.
- Argon2id stays on the server, with a concurrency cap (decided 27 Nov).
