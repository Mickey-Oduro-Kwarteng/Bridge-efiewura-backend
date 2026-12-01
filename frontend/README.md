# Bridge Gatehouse – frontend

React + TypeScript + Vite (pnpm), Tailwind, React Router, lucide-react.

It runs on its own: the API is mocked in the browser (MSW) and Face ID can be simulated. Switching to the
real backend is a setting, not a code change.

## Run it

```bash
pnpm install
pnpm dev          # http://localhost:5173 (or the next free port)
pnpm test         # crypto + every user flow against the mock API
pnpm build
```

Open it as `http://localhost:<port>`, not `127.0.0.1`: passkeys are tied to the name `localhost`.

### Settings (`.env.local`, see `.env.example`)

| Variable           | Values                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------- |
| `VITE_API_MOCK`    | `true` (default): mocked API, no backend needed. `false`: real backend through the dev proxy |
| `VITE_PASSKEY`     | `mock` (default): Face ID simulated. `real`: this device's Windows Hello / Touch ID / phone  |
| `API_PROXY_TARGET` | Backend address for `VITE_API_MOCK=false` (default `http://localhost:3000`)                  |

### Mock accounts

The mock seeds itself on first load (about a second). Both accounts' passkeys are already on the mock "device".

| Email                     | Master password           | Role  |
| ------------------------- | ------------------------- | ----- |
| ama.owusu@thebridge.com   | Kente-Lantern-Harbour-42  | staff |
| kofi.mensah@thebridge.com | Baobab-Copper-Rainfall-17 | admin |

Also seeded: a disabled account, a locked one, and a full recovery waiting for approval.

In the browser console: `gatehouseMock.inbox()` shows sent emails with their links, `gatehouseMock.reset()`
starts over. Mock data is per port (it lives in localStorage).

## How it's built

```
src/
  api/        HTTP client (cookie, CSRF, errors), one typed function per endpoint, types
              schema.d.ts is generated from api/openapi.json: `pnpm sync:api` after backend changes
  crypto/     Argon2id (in a Web Worker), HKDF, AES-GCM envelopes, RSA-OAEP: the backend's reference, in TS
  passkey/    one interface; real (@simplewebauthn/browser + PRF) and mock implementations
  session/    who is signed in, vault key (memory only), idle sign-out, React hooks
  vault/      decrypted items in memory, sync by revision, conflicts, trash, password health
  flows/      every user flow as plain functions: sign-in, sign-up, recovery x3, devices,
              step-up, password change, admin. Pages call these, never fetch directly.
  mocks/      the mock API: every endpoint, same rules and error codes as the backend
  styles/     design tokens (Tailwind @theme) and base styles; fonts are bundled
  brand/      logo, artwork, site logos (bundled Simple Icons, matched from the URL in the browser)
  ui/         building blocks: buttons, fields, dialogs, toasts, chips, tabs… (import from '@/ui')
  features/   pieces shared by pages: step-up dialog, mock Face ID sheet, clipboard, vault sync…
  layouts/    sign-in layout (the card) and the app shell (blue sidebar, sheet, phone tab bar)
  pages/      one folder per screen
  router/     routes, guards, paths (including the ones the backend's emails link to)
```

Rules the code keeps:

- The master password, vault key and item contents never leave the browser. The server gets proofs and ciphertext.
- The vault key lives in one module variable (`session/session.ts`), never in React state, storage or the URL.
  After a reload the session survives but the vault is locked: sign in again to open it.
- Switch on error `code`, never on `message`. Server messages can be shown as they are.
- Sensitive actions go through `withStepUp`, which runs the Face ID check when the server asks for one.
- No source file over 250 lines (tests excepted). Accessibility: `/dev/ui` and every page pass axe (WCAG 2.1 AA).

## Connecting the real backend

Nothing in the code changes: the flows call the same endpoints the mock answers.

1. **Database.** PostgreSQL 13+ with a `gatehouse` database and user matching `DATABASE_URL` in the backend's
   `.env` (`createdb gatehouse`, see the backend README).
2. **Backend `.env`** (copy `../.env.example`):
   - `SERVER_SECRET`: 32+ random characters.
   - `WEB_ORIGIN`: the exact address the app is opened at, port included, because passkeys check it. Vite picks
     the next free port, so list a few: `http://localhost:5173,http://localhost:5174,http://localhost:5175`.
     The first one is used in email links, so put the port you actually use first.
   - `DEV_INBOX=true` (development only) so the "Open the email (development only)" button works.
   - Full recovery (lost password and devices) also needs the recovery-key service: `npm run recovery-key:generate`
     and `RECOVERY_SERVICE_*` (see the backend README).
3. **Start the backend:** `npm run start:dev` in `../` (migrations run on boot). Check
   http://localhost:3000/api/v1/health/ready.
4. **Here,** in `.env.local`: `VITE_API_MOCK=false` and `VITE_PASSKEY=real`, then `pnpm dev`. Requests go through
   the dev proxy, so there's no CORS to set up. Open it at `http://localhost:<port>`, not 127.0.0.1.
5. **First admin:** sign up as yourself, set up Face ID, then `npm run make-admin -- you@thebridge.com` in `../`.
6. Walk the eight steps in the backend's `docs/DEMO.md`.
