# Bridge Gatehouse – backend

Web password vault for TheBridge staff. NestJS + PostgreSQL + TypeORM, Argon2id, WebAuthn passkeys (SimpleWebAuthn).
Vaults are encrypted in the browser; the server only ever stores ciphertext and cannot read anyone's passwords.

Covers the 3-day build tickets GH-01 to GH-11 (sign-up, two-step sign-in, sessions, lockout, vault, Face ID recovery, admin).

## Setup

Needs Node 20+ and PostgreSQL 13+.

```bash
npm install
cp .env.example .env          # then set SERVER_SECRET to 32+ random characters
createdb gatehouse            # or: psql -c "create database gatehouse"
npm run start:dev             # runs migrations on boot
```

- API: http://localhost:3000/api/v1
- Swagger: http://localhost:3000/api/docs (not served in production)
- Health: `GET /api/v1/health`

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
| `SMTP_HOST` / `SMTP_PORT` | Leave empty to write mail to `var/inbox/*.eml`, or point at Mailpit |
| `MAIL_FROM`, `IT_ALERT_EMAIL` | Sender, and where recovery alerts to IT go |
| `RECOVERY_PUBLIC_KEY_PEM` | Company recovery public key served by `/config` (follow-up GH-16) |

## Local test inbox

No real email service yet (follow-up). Either:

- leave `SMTP_HOST` empty: emails land in `var/inbox/` as `.eml` files, and `GET /api/v1/dev/inbox` shows the last 20 (development only), or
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

30 end-to-end tests run against a real database and follow the day-3 demo: personal email refused, link single-use and
15-minute expiry, password alone never opens the vault, Face ID completes sign-in, 5 failures lock for 15 minutes
(on either step, and for unknown emails too), CSRF, sign out / everywhere, idle timeout, vault conflict and deletion sync,
database holds only ciphertext, Face ID recovery keeps every item, disabling signs someone out at once, and a test that
no admin response contains any vault data or key material.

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

**Sign-in:** `POST /auth/prelogin` (salt) → `POST /auth/password` (partial session) → `POST /auth/passkey/options` →
`POST /auth/passkey` (full session + `wrappedKeyPw`).

**Face ID recovery:** `POST /recovery/passkey/options` → `POST /recovery/passkey/verify` (returns `wrappedKeyPasskey` and a
10-minute recovery token) → `POST /recovery/complete` (new password; all sessions end; staff member and IT emailed).

Every changing request needs the `x-csrf-token` header (token comes back from each sign-in step and `GET /auth/session`).
Session cookie `gh_session` is HttpOnly, SameSite=Strict, Secure in production.

## Changes from the scope doc

- `POST /auth/passkey/options` added: the passkey step needs its own challenge.
- `/passkeys/register/*` is **not** open to a password-only (partial) session, unlike the scope table: that would let anyone
  with just the password register their own second factor. It's allowed right after sign-up (enrol session) and from a
  full session.
- A `challenge` table was added for single-use WebAuthn challenges; `recovery_request` holds the hashed recovery token.
- `DELETE /vault/items/:id` keeps an empty tombstone so other devices learn about the deletion; trash is GH-14.
- Admin changes don't need a fresh Face ID check yet (step-up is GH-12/GH-19).
- TypeORM instead of Prisma (the scope allows either).
