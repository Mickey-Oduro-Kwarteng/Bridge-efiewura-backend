# Bridge Gatehouse – backend

Web password vault for TheBridge staff. NestJS + PostgreSQL + TypeORM, Argon2id, WebAuthn passkeys (SimpleWebAuthn).
Vaults are encrypted in the browser; the server only ever stores ciphertext and cannot read anyone's passwords.

Covers all backend tickets GH-01 to GH-20: sign-up, two-step sign-in, sessions, lockout, vault with trash, devices and Face ID step-up,
password change, activity log, three recovery paths (Face ID, lost device, full recovery with the company key), security alerts with
"This wasn't me", admin (staff, audit log, settings, recovery approvals), Docker, CI and encrypted backups.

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

Make yourself an admin after signing up and registering Face ID:

```bash
npm run make-admin -- you@thebridge.com
```

## Environment variables

| Variable | What it is |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `ALLOWED_EMAIL_DOMAINS` | Comma-separated domains allowed to sign up (SR-01) |
| `RP_ID` | WebAuthn relying party id: `localhost` locally, the real hostname later |
| `RP_NAME` | Name shown in the passkey prompt |
| `WEB_ORIGIN` | Frontend origin(s), comma-separated. Used for CORS, WebAuthn origin checks and email links |
| `SERVER_SECRET` | 32+ chars. Makes fake prelogin salts for unknown emails |
| `COOKIE_SECURE` | `true` behind HTTPS (forced on in production) |
| `NODE_ENV` | **Required.** `development`, `test` or `production` |
| `TRUST_PROXY` | Number of proxies in front (e.g. `1`). Empty = ignore `X-Forwarded-For` |
| `RUN_MIGRATIONS` | Run migrations on boot. Default true in development, false in production |
| `LOG_LEVEL` | JSON log level, default `info` |
| `DEV_INBOX` | `true` serves `/dev/inbox` locally. Refused in production |
| `VAULT_MAX_ITEMS` / `VAULT_MAX_BYTES` | Vault quota per person (default 5,000 items / 20 MB) |
| `SIGNUP_MAIL_PER_MINUTE` / `SIGNUP_MAIL_PER_DAY` | Sign-up emails per address (default 1 / 5) |
| `ARGON2_MAX_CONCURRENT` / `ARGON2_MAX_QUEUE` | Argon2 checks at once (default cores − 1) and queue length (16) before sign-in answers 503 |
| `SMTP_HOST` / `SMTP_PORT` | Leave empty to write mail to `var/inbox/*.eml`, or point at Mailpit |
| `MAIL_FROM`, `IT_ALERT_EMAIL` | Sender, and where recovery alerts to IT go |
| `RECOVERY_PUBLIC_KEY_PEM` | Company recovery public key served by `/config` (follow-up GH-16) |

## Local test inbox

No real email service yet (follow-up). Either:

- leave `SMTP_HOST` empty: emails land in `var/inbox/` as `.eml` files. With `DEV_INBOX=true`, `GET /api/v1/dev/inbox` also shows the last 20, or
- run Mailpit: `docker run -p 1025:1025 -p 8025:8025 axllent/mailpit`, set `SMTP_HOST=localhost`, open http://localhost:8025.

## Testing Face ID locally

WebAuthn works on `http://localhost` without HTTPS. Keep `RP_ID=localhost` and open the frontend at `http://localhost:5173`
(not `127.0.0.1`, which is a different origin). Touch ID / Windows Hello / Android or iPhone via the QR code all work.

To exercise flows without a browser, the tests use a software passkey (`test/helpers/soft-authenticator.ts`).
In Chrome you can also add a virtual authenticator: DevTools → ⋮ → More tools → WebAuthn.

## Tests

```bash
createdb gatehouse_test
DATABASE_URL_TEST=postgresql://gatehouse:gatehouse@localhost:5432/gatehouse_test npm test
```

85 tests (`npm test` deletes everything in the test database first, so never point it at your real one):

- `test/unit.spec.ts`, `test/unit-services.spec.ts`: no database. Configuration safety, the Argon2 limiter, the browser crypto
  reference (key derivation, encryption round trips, tamper detection), password proofs, lockout, Resend, settings, recovery-key input checks.
- `test/gatehouse.e2e.spec.ts`: the day-3 demo against a real database. Sign-up, two-step sign-in, lockout, CSRF, sessions,
  vault, Face ID recovery, admin, and the review fixes.
- `test/tickets.e2e.spec.ts`: GH-12 to GH-19 against a real database and a real recovery-key service. Devices and step-up,
  password change, sessions, trash, activity, lost device, "This wasn't me", admin audit/settings, full recovery.

## How the crypto fits together (frontend contract)

`test/helpers/client-crypto.ts` is the reference for what the browser does:

```
masterKey  = Argon2id(password, salt, kdfParams)        # kdfParams from GET /config; server refuses weaker ones
authProof  = HKDF-SHA256(masterKey, "gatehouse-auth")   # 32 bytes, base64 → sent to the server
wrapKey    = HKDF-SHA256(masterKey, "gatehouse-wrap")   # never leaves the browser
vaultKey   = 32 random bytes, made once at sign-up
wrappedKeyPw      = AES-256-GCM(wrapKey, vaultKey)
wrappedKeyPasskey = AES-256-GCM(HKDF(passkey PRF output), vaultKey)   # Face ID recovery backup (SR-10)
item.encryptedData = AES-256-GCM(vaultKey, JSON{site,url,username,password,notes})
envelope format: "v1.<iv base64url>.<ciphertext+tag base64url>"
```

The server hashes `authProof` again with Argon2id before storing it (SR-03).
Password rules (12+ chars, not containing name/email, not common words) are checked in the browser, since the password
never reaches the server.

## Flows

**Sign-up:** `POST /signup/start` → email link → `POST /signup/verify` → `POST /signup/complete` (enrol session) →
`POST /passkeys/register/options` → `POST /passkeys/register/verify` (account becomes usable, session becomes full).
When a company recovery key is set up, `/signup/complete` must include `wrappedKeyCompany`: the vault key encrypted with
RSA-OAEP (SHA-256) to the public key from `GET /config`.

**Sign-in:** `POST /auth/prelogin` (salt) → `POST /auth/password` (partial session) → `POST /auth/passkey/options` →
`POST /auth/passkey` (full session + `wrappedKeyPw`).

**Face ID step-up (SR-09):** signing in counts as a Face ID check for 5 minutes. After that, sensitive actions answer
`403 STEP_UP_REQUIRED`: do `POST /account/step-up/options` → `POST /account/step-up/verify`, then retry. Needed for: adding or
removing a device, changing the master password, every admin change, and approving recoveries.

**Devices:** `GET /passkeys`, `PATCH /passkeys/:id` (rename), `DELETE /passkeys/:id` (never the last one). Adding one from a
full session uses the same `/passkeys/register/*` calls.

**Account:** `POST /account/password` (current proof + new material; other sessions end), `GET /account/sessions`,
`DELETE /account/sessions/:id`, `GET /account/activity`.

**Vault trash:** `DELETE /vault/items/:id` moves to the trash; `GET /vault/trash`, `POST /vault/items/:id/restore`,
`DELETE /vault/trash/:id`. Items are wiped 30 days after deletion.

**Recovery:**

| Lost | Calls | Result |
| --- | --- | --- |
| Password only | `/recovery/passkey/options` → `/recovery/passkey/verify` → `/recovery/complete` | New password; every session ends |
| A device, password known | `/recovery/device/start` (email link) → `/recovery/device/verify` (link + password proof) → `/passkeys/register/*` | New device registered |
| Password and every device | `/recovery/full/start` → `/recovery/full/verify` (link + one-off RSA public key from the browser) → an admin approves → `/recovery/full/status` (returns the vault key encrypted to the one-off key) → `/recovery/full/complete` → `/passkeys/register/*` | New password and device; old devices removed |

Every recovery, new device, removed device and password change emails the staff member a "This wasn't me" link
(`POST /security/not-me`), which signs them out everywhere and tells IT. Recoveries are also copied to IT.

**Admin:** `/admin/users` (list, details, disable/enable, role, unlock, sign out everywhere), `/admin/audit` (filter by person,
event and dates), `/admin/settings` (allowed email domains, idle timeout, lockout rules; used live),
`/admin/recoveries` (list, approve, reject; never your own).

Every changing request needs the `x-csrf-token` header (token comes back from each sign-in step and `GET /auth/session`).
Session cookie `gh_session` is HttpOnly, SameSite=Strict, Secure in production. Swagger lists every response shape and error code.

## Recovery-key service (full recovery)

A separate process, `dist/recovery-key-service/main.js`, holds the company recovery **private** key. The API never has it. It
only re-encrypts a vault key from its company copy to a one-off public key made in the staff member's browser, and only when
the API asks with `RECOVERY_SERVICE_TOKEN`. The API asks only after an admin approves (with Face ID, never for their own account).

1. Once, on a trusted machine: `npm run recovery-key:generate -- ./secrets`. Back up `secrets/recovery-private.pem` offline
   (for example, printed and in a safe). Losing it makes full recovery impossible; leaking it lets whoever has it, *together
   with the database*, open vaults.
2. API settings: `RECOVERY_PUBLIC_KEY_PEM` (contents of `recovery-public.pem`), `RECOVERY_SERVICE_URL`, `RECOVERY_SERVICE_TOKEN`.
3. Service settings: `RECOVERY_PRIVATE_KEY_FILE`, `RECOVERY_SERVICE_TOKEN`, `RECOVERY_SERVICE_PORT` (4100),
   `RECOVERY_SERVICE_HOST` (127.0.0.1). Never publish its port. In `docker-compose.yml` it sits on an internal-only network.

Accounts created before the key was set up have no company copy and can't use full recovery. Ask them to change their
password once the key exists so the browser can add it. (Frontend: send `wrappedKeyCompany` again on password change. This is a small follow-up.)

## Docker

```bash
cp .env.docker.example .env.docker      # fill it in (for a local try-out: NODE_ENV=development, SMTP_HOST=mailpit)
npm run recovery-key:generate -- ./secrets
docker compose up -d --build
```

This starts PostgreSQL (published on `127.0.0.1:5433`, so it doesn't clash with another Postgres on 5432), a one-off
`migrate` step, the API on port 3000, the recovery-key service (internal network only) and Mailpit (http://localhost:8025).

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

- Sign-in: 5 failures on either step lock sign-in for 15 minutes. Each attempt is reserved before the password or passkey is checked, so parallel guesses can't get past the limit. Extra attempts already in flight get `429 TOO_MANY_ATTEMPTS`, unchecked.
- Face ID recovery has its own counter (5 failures, 15 minutes). Wrong passwords never block recovery, and failed recoveries never block sign-in.
- Sign-in answers `503 BUSY` when too many Argon2 checks are queued, instead of slowing everyone down.

## Changes from the scope doc

- TypeORM instead of Prisma (the scope allows either).
- `POST /auth/passkey/options` added: the passkey step needs its own challenge.
- `/passkeys/register/*` is **not** open to a password-only (partial) session, unlike the scope table: that would let anyone
  with just the password register their own second factor. It's allowed right after sign-up or lost-device recovery (enrol
  session), and from a full session with a fresh Face ID check.
- Extra tables and columns: `challenge` (single-use WebAuthn challenges), `mail_send` (email cooldowns), recovery counters on
  `user`, `step_up_at` on `session`, `purged_at` on `vault_item`, and approval fields on `recovery_request`.
- Full recovery is approved by one admin (decided 27 Nov). The approving admin never sees the vault key.
- Face ID recovery has its own lockout counter, so wrong passwords can't block it (decided 27 Nov).
- Argon2id stays on the server, with a concurrency cap (decided 27 Nov).
