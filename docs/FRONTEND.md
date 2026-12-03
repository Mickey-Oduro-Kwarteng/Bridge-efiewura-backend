# Gatehouse API — notes for the frontend

The full contract is `docs/openapi.json` (OpenAPI 3). Import it into Postman/Insomnia, or generate a typed client:

```bash
npx openapi-typescript docs/openapi.json -o src/api/schema.d.ts
```

With the API running in development, the same docs are live at **http://localhost:3000/api/docs**.
Regenerate the file after backend changes with `npm run openapi`.

## Run the backend on your laptop

You need Docker Desktop and the backend folder. Nothing else to install, no `.env`, no keys.

```bash
cd backend
docker compose -f docker-compose.dev.yml up -d --build
```

The first build takes a few minutes. Then:

| What | Where |
|---|---|
| API | http://localhost:3000/api/v1 |
| Swagger (try requests here) | http://localhost:3000/api/docs |
| Emails (sign-up links, recovery links) | http://localhost:8025 |
| Working reference of every flow | http://localhost:3000/dev-test |

- Sign up with **any `@thebridge.com` address**: no email really leaves your laptop, every email lands in Mailpit.
- Sign-in codes are emailed too: open Mailpit to read them.
- Your dev server is allowed on ports 5173, 4200, 3001 and 8080. On another port, start with
  `WEB_ORIGIN=http://localhost:1234 docker compose -f docker-compose.dev.yml up -d` (PowerShell: `$env:WEB_ORIGIN="http://localhost:1234"` first).
- Make yourself admin (after finishing sign-up):
  `docker compose -f docker-compose.dev.yml exec api npm run make-admin -- you@thebridge.com`
- Logs: `docker compose -f docker-compose.dev.yml logs -f api`
- Stop: `docker compose -f docker-compose.dev.yml down`. Wipe all data: add `-v`.
- After pulling backend changes: run the `up -d --build` command again.

## Pages the emails link to

Emails link to the **first** allowed origin (default `http://localhost:5173`), so the frontend needs these routes. Each reads `token` from the query string and posts it to the matching endpoint:

| Route | Then call |
|---|---|
| `/signup/confirm?token=` | `POST /signup/verify`, then `/signup/complete` |
| `/recover/full?token=` | `POST /recovery/full/verify` |
| `/security/not-me?token=` | `POST /security/not-me` |
| `/admin/recoveries` | admin list of full-recovery requests |

## The rules every request follows

| Rule | What to do |
|---|---|
| Base path | `/api/v1` |
| Body | JSON only (`content-type: application/json`), otherwise `415` |
| Auth | HttpOnly cookie `gh_session`. Use `fetch(..., { credentials: 'include' })`. You never read or store it |
| CSRF | Every non-GET request sends header `x-csrf-token`. Take it from any response that has `csrfToken` (sign-in, sign-up, `GET /auth/session`) |
| Origin | Your dev URL must be in the backend `WEB_ORIGIN` (default `http://localhost:5173`). Add others comma-separated |
| Errors | Always `{ statusCode, code, message }`. Switch on `code`, not on `message` |
| Page reload | Call `GET /auth/session` to get the stage, user and a fresh CSRF token |

Common error codes: `TOO_MANY_ATTEMPTS` (429, show the wait), `BUSY` (503, retry shortly), `STEP_UP_REQUIRED` (ask for an emailed code, then retry), `OTP_INVALID` (wrong code; show `triesLeft`), `OTP_EXPIRED` (410: offer "send a new code"), `OTP_COOLDOWN` (429: show `retryAfterSeconds`), `OTP_LIMIT` (429: too many codes, start again later), `VAULT_CONFLICT` (409 on vault update: reload the item), `VAULT_FULL` (quota reached), `NOT_SIGNED_IN` (401: go to sign-in), `SESSION_STAGE` (wrong step for this session).

## Session stages

- **partial**: password OK, emailed code not entered yet. Only `auth/code` and `auth/code/resend` are allowed.
- **full**: signed in.
- **step-up**: sensitive actions (change password, every admin change, approve recovery) need an emailed-code check in the last 5 minutes: `POST /account/step-up/send` → show a code box → `POST /account/step-up/verify` with `{ code }`, then retry. Signing in or signing up counts as a check.

## Flows in order

**Sign-up:** `signup/start` (email) → user clicks emailed link → `signup/verify` → `signup/complete` (password proof + encrypted vault key). They're signed in straight away.

**Sign-in:** `auth/prelogin` (salt + Argon2 settings) → `auth/password` (proof; answers `{ next: 'code', sentTo, expiresInMinutes, resendAfterSeconds }`) → show a 6-digit code box → `auth/code` with `{ code }` (returns the wrapped vault key; decrypt it in the browser). "Send a new code" calls `auth/code/resend`; enable it after `resendAfterSeconds`. Use `autocomplete="one-time-code"` and `inputmode="numeric"` on the code box.

**Forgot password:** `recovery/full/start` → link → `recovery/full/verify` (send a one-off RSA public key made in the browser) → poll `recovery/full/status` until an admin approves → open `rewrappedKey` with the one-off private key → `recovery/full/complete` with the new password material → send them to sign in. Keep the one-off private key in memory in the same tab.

## The browser does the crypto

The server never sees the password, the vault key or item contents. The frontend must:

- `masterKey = Argon2id(password, salt, m=65536 KiB, t=3, p=1)` (32 bytes). Salt and settings come from `auth/prelogin` or `config`.
- `authProof = HKDF-SHA256(masterKey, info "gatehouse-auth")`, sent as base64. `wrapKey = HKDF(masterKey, "gatehouse-wrap")`.
- Encrypt with AES-256-GCM. Envelope string: `v1.<iv base64url>.<ciphertext+tag base64url>`.
- Company copy: RSA-OAEP SHA-256 of the vault key with the public key from `GET /config`.

A working reference implementation is in `dev-test-page/gh-crypto.js` (all helpers above) and `dev-test-page/app.js` (every flow end to end, using `hash-wasm`). Copy from these rather than re-deriving.
