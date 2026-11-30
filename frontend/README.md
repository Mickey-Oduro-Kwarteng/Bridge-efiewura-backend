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
  vault/      decrypted items in memory, sync by revision, conflicts, trash
  flows/      every user flow as plain functions: sign-in, sign-up, recovery x3, devices,
              step-up, password change, admin. Pages call these.
  mocks/      the mock API: every endpoint, same rules and error codes as the backend
  router/     routes, guards, paths (including the ones the backend's emails link to)
  pages/      (waiting for the design)
```

Rules the code keeps:

- The master password, vault key and item contents never leave the browser. The server gets proofs and ciphertext.
- The vault key lives in one module variable (`session/session.ts`), never in React state, storage or the URL.
  After a reload the session survives but the vault is locked: sign in again to open it.
- Switch on error `code`, never on `message`. Server messages can be shown as they are.
- Sensitive actions go through `withStepUp`, which runs the Face ID check when the server asks for one.

## Connecting the real backend

1. Backend `.env`: `WEB_ORIGIN` must list the exact address the app is opened at, port included, since
   passkeys check it. If the port moves, list a few: `http://localhost:5173,http://localhost:5174,http://localhost:5175`.
   The first one is used in email links.
2. Here: `VITE_API_MOCK=false`, `VITE_PASSKEY=real`, then `pnpm dev`. Requests go through the dev proxy, so there's no CORS to set up.
3. Walk the eight steps in the backend's `docs/DEMO.md`.
