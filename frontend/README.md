# Bridge Gatehouse – frontend

React + TypeScript + Vite (pnpm), Tailwind, React Router, lucide-react.

It runs on its own: the API is mocked in the browser (MSW), emails included. Switching to the real backend
is a setting, not a code change.

Sign-in is two steps: the master password, then a 6-digit code emailed to the work address. Sensitive
changes (master password, every admin action) ask for a fresh emailed code ("Confirm it's you").

## Run it

```bash
pnpm install
pnpm dev          # http://localhost:5173 (or the next free port)
pnpm test         # crypto + every user flow against the mock API
pnpm build
```

### Settings (`.env.local`, see `.env.example`)

| Variable           | Values                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------- |
| `VITE_API_MOCK`    | `true` (default): mocked API, no backend needed. `false`: real backend through the dev proxy |
| `API_PROXY_TARGET` | Backend address for `VITE_API_MOCK=false` (default `http://localhost:3000`)                  |

### Mock accounts

The mock seeds itself on first load (about a second). Sign-in codes land in the mock inbox: in development
builds, "Fill in the code (development only)" under the code boxes reads it for you.

| Email                     | Master password           | Role  |
| ------------------------- | ------------------------- | ----- |
| ama.owusu@thebridge.com   | Kente-Lantern-Harbour-42  | staff |
| kofi.mensah@thebridge.com | Baobab-Copper-Rainfall-17 | admin |

Also seeded: a disabled account, a locked one, and a full recovery waiting for approval.

In the browser console: `gatehouseMock.code()` is the newest emailed code, `gatehouseMock.inbox()` shows sent
emails with their links and codes, `gatehouseMock.reset()` starts over. Mock data is per port (it lives in
localStorage).

## How it's built

```
src/
  api/        HTTP client (cookie, CSRF, errors), one typed function per endpoint, types
              schema.d.ts is generated from api/openapi.json: `pnpm sync:api` after backend changes
  crypto/     Argon2id (in a Web Worker), HKDF, AES-GCM envelopes, RSA-OAEP: the backend's reference, in TS
  session/    who is signed in, vault key (memory only), idle sign-out, React hooks
  vault/      decrypted items in memory, sync by revision, conflicts, trash, password health
  flows/      every user flow as plain functions: sign-in (password + code), sign-up, recovery,
              step-up, password change, admin. Pages call these, never fetch directly.
  mocks/      the mock API: every endpoint, same rules and error codes as the backend
  styles/     design tokens (Tailwind @theme) and base styles; fonts are bundled
  brand/      logo, artwork, site logos (bundled Simple Icons, matched from the URL in the browser)
  ui/         building blocks: buttons, fields (incl. the 6-box code field), dialogs, toasts, tabs… ('@/ui')
  features/   pieces shared by pages: step-up dialog, emailed-code helpers, clipboard, vault sync…
  layouts/    sign-in layout (the card) and the app shell (blue sidebar, sheet, phone tab bar)
  pages/      one folder per screen
  router/     routes, guards, paths (including the ones the backend's emails link to)
```

Rules the code keeps:

- The master password, vault key and item contents never leave the browser. The server gets proofs and ciphertext.
- The vault key lives in one module variable (`session/session.ts`), never in React state, storage or the URL.
  After a reload the session survives but the vault is locked: sign in again to open it.
- Switch on error `code`, never on `message`. Server messages can be shown as they are.
- Sensitive actions go through `withStepUp`, which asks for an emailed code when the server wants one.
- No source file over 250 lines (tests excepted). Accessibility: `/dev/ui` and every page pass axe (WCAG 2.1 AA).

## Connecting the real backend

Nothing in the code changes: the flows call the same endpoints the mock answers.

1. **Start the backend** (needs Docker Desktop), in `../`:
   `docker compose -f docker-compose.dev.yml up -d --build`. It brings the API (http://localhost:3000), the
   database, the recovery-key service and Mailpit (every email, at http://localhost:8025). Ports 5173, 4200,
   3001 and 8080 are allowed; Vite moves to the next free port, so on another port start it with
   `WEB_ORIGIN=http://localhost:<port>` set (PowerShell: `$env:WEB_ORIGIN="http://localhost:<port>"` first).
   Emailed links point at the first allowed origin.
2. **Here,** in `.env.local`: `VITE_API_MOCK=false`, then `pnpm dev`. Requests go through the dev proxy, so
   there's no CORS to set up.
3. **Codes and links:** read them in Mailpit, or use the development-only "Fill in the code" / "Open the
   email" buttons (the dev compose file turns on `DEV_INBOX`).
4. **First admin:** sign up as yourself, then
   `docker compose -f docker-compose.dev.yml exec api npm run make-admin -- you@thebridge.com` in `../`.
5. Walk the eight steps in the backend's `docs/DEMO.md`.
