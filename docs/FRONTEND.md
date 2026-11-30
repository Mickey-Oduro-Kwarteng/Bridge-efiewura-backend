# Gatehouse API — notes for the frontend

The full contract is `docs/openapi.json` (OpenAPI 3). Import it into Postman/Insomnia, or generate a typed client:

```bash
npx openapi-typescript docs/openapi.json -o src/api/schema.d.ts
```

With the API running in development, the same docs are live at **http://localhost:3000/api/docs**.
Regenerate the file after backend changes with `npm run openapi`.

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

Common error codes: `TOO_MANY_ATTEMPTS` (429, show the wait), `BUSY` (503, retry shortly), `STEP_UP_REQUIRED` (run the Face ID check, then retry), `VAULT_CONFLICT` (409 on vault update: reload the item), `VAULT_FULL` (quota reached), `NOT_SIGNED_IN` (401: go to sign-in), `SESSION_STAGE` (wrong step for this session).

## Session stages

- **partial**: password OK, passkey not done yet. Only the passkey step is allowed.
- **enrol**: just signed up or recovered. Only passkey registration is allowed.
- **full**: signed in.
- **step-up**: sensitive actions (remove device, change password, admin settings, approve recovery) need a Face ID check in the last 5 minutes: `POST /account/step-up/options` → WebAuthn → `/account/step-up/verify`.

## Flows in order

**Sign-up:** `signup/start` (email) → user clicks emailed link → `signup/verify` → `signup/complete` (password proof + encrypted vault key) → `passkeys/register/options` → `navigator.credentials.create` → `passkeys/register/verify`.

**Sign-in:** `auth/prelogin` (salt + Argon2 settings) → `auth/password` (proof) → `auth/passkey/options` → `navigator.credentials.get` → `auth/passkey` (returns the wrapped vault key; decrypt it in the browser).

**Lost device, know password:** `recovery/device/start` → emailed link → `recovery/device/verify` → register a new passkey.

**Forgot password, have device:** `recovery/passkey/options` → WebAuthn → `recovery/passkey/verify` → `recovery/complete`.

**Lost both:** `recovery/full/start` → link → `recovery/full/verify` (send a one-off public key) → poll `recovery/full/status` until an admin approves → `recovery/full/complete` → register a new passkey.

## The browser does the crypto

The server never sees the password, the vault key or item contents. The frontend must:

- `masterKey = Argon2id(password, salt, m=65536 KiB, t=3, p=1)` (32 bytes). Salt and settings come from `auth/prelogin` or `config`.
- `authProof = HKDF-SHA256(masterKey, info "gatehouse-auth")`, sent as base64. `wrapKey = HKDF(masterKey, "gatehouse-wrap")`.
- Encrypt with AES-256-GCM. Envelope string: `v1.<iv base64url>.<ciphertext+tag base64url>`.
- Passkey backup of the vault key uses the WebAuthn **PRF** extension: salt = `SHA-256("gatehouse-prf-v1")`, key = `HKDF(prf, "gatehouse-passkey-wrap")`. **Never send the PRF output to the server**: remove `clientExtensionResults.prf.results` before posting.
- Company copy: RSA-OAEP SHA-256 of the vault key with the public key from `GET /config`.

A working reference implementation is in `dev-test-page/gh-crypto.js` (all helpers above) and `dev-test-page/app.js` (every flow end to end, using `@simplewebauthn/browser` and `hash-wasm`). Copy from these rather than re-deriving.

## Coming later

A provider face check (liveness + match) at sign-up, sign-in, recovery and step-up is planned but not built yet. Expect one extra step in those flows; the endpoints above will not change shape.
