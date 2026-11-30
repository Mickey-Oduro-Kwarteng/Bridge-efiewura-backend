# Efiewura frontend: handoff

Status as of 2026-11-30. Read this first, then `README.md`.

## What this is

A frontend for the backend in this repo (`../`, NestJS). Its backend name is "Bridge Gatehouse": a zero-knowledge password vault for TheBridge staff.
The UI is called **Efiewura**. The frontend lives in `frontend/` inside the backend's git repo on purpose: the owner must use this repo, so never propose a separate one.
`frontend/` is **untracked and uncommitted**. Commit only when asked, and only frontend files.

Stack (owner's choice): React 19 + TypeScript + Vite 8 + pnpm, Tailwind 4, React Router 8, lucide-react.

## Where things stand

| Part | State |
|---|---|
| Core logic (API client, crypto, passkeys, mock API, session, vault, all flows) | **Done.** 46 tests pass, `tsc -b` and lint clean |
| Visual design | **Done and approved.** The spec is `C:\Users\USER\Desktop\efiewura-ui-preview.html`; open it with `#style=selected2` (the "★ Selected 2" button) |
| Phase 1 (foundation) | **Done 2026-11-30, awaiting the owner's review.** Tokens, fonts, brand, primitives, layouts. 58 tests, tsc, lint, build clean |
| Real screens | Phases 2–6 not started. Pages are placeholders drawn inside the real layouts (`src/pages/Placeholder.tsx`) |

**Rule from the owner: modular folders, and no file over 250 lines except tests** (generated `schema.d.ts` exempt). Check with `wc -l` at the end of each phase.

Review aids: `pnpm dev`, then `/dev/ui` (dev builds only) shows every building block and, in mock mode, one-click sign-in as Ama/Kofi through the real flow, so the shell can be seen before the real sign-in page exists.

## Build order (approved)

After each phase, the owner reviews it running in the browser. Tests, typecheck and lint must pass at the end of every phase.

1. **Foundation:**
   - Tailwind tokens (brand `#020887`, greys, status colours, radii, shadows, slow ease-in-out). Fonts bundled locally: Geist, Urbanist, Geist Mono.
   - Logo and logo-bar artwork. Site logos from Simple Icons, **bundled locally**.
   - Primitives: buttons, fields, toggle, slider, strength meter/ring, toast with clipboard countdown, dialogs incl. "Confirm it's you" (wire to `setStepUpHandler`), loading/error states, fake Face ID sheet for mock mode (`setMockPasskeyPrompt`).
   - Layouts: sign-in layout (never scrolls), app shell (docked blue sidebar, slow collapse, state remembered; white sheet; page header; auto-lock countdown), phone bottom bar with raised +.
2. **Getting in:**
   - Sign in → Face ID; Vault locked (with reason).
   - Create your vault → Check your email → Create master password → Set up Face ID → empty vault.
   - **Checkpoint:** one run with real Windows Hello (`VITE_PASSKEY=real`).
3. **Vault:** Vault (tiles bar, search, "Needs attention", table/list, copy with auto-clear, health in browser) → Password details → Add/Edit (one form, conflict strip) → Generator → Trash. **Milestone:** backend `docs/DEMO.md` steps 1–4.
4. **Account and recovery:**
   - Account & security, Change master password, Add a device.
   - Recovery: chooser, forgot password (Face ID), email link, lost device, lost both (waiting/approved/rejected, survives reload), "This wasn't me".
5. **Admin:** Staff & access, staff member, recoveries, audit log, settings.
6. **Finish and connect:**
   - 404, browser not supported; accessibility pass (keyboard, focus, reduced motion).
   - Real backend: `VITE_API_MOCK=false` + `VITE_PASSKEY=real`; add dev ports to backend `WEB_ORIGIN`; add `pnpm test:live` (flow tests against the real API); walk all 8 demo steps.

## Design rules the owner insisted on

The preview is the spec. These came up explicitly:

- **Look:**
  - Bento style, brand blue + white.
  - Sidebar is **docked, brand blue**, with the blue framing one white content sheet; it collapses to icons with a slow ease-in-out.
  - The active nav item (white pill, blue text) **must stay visible on hover**.
- **Auth pages** (sign in, Face ID, sign-up steps, recovery…): centred wide card over logo-bar artwork. **No scrolling** on desktop or phone.
- **Layout:**
  - Phone: no cards; content full width; blue bottom bar with a raised round "+".
  - Fewer cards everywhere: use sections, rows and dividers.
- **Vault:**
  - Three tiles joined into **one rounded bar with gradient dividers**, then a table.
  - Tapping a row opens a **Password details page**, not a drawer.
  - Search appears **only** on the vault page.
- **Password details:** no status chips (owner hates the "Strong" / "Encrypted on this device" chips). Warning strip only for weak or reused passwords.
- **Wording:** "Add password", never "New item". Plain, clear language.
- **Show only what the backend sends:**
  - No device names on edit conflicts.
  - No city for sessions (IP + browser only).
  - "Recovery pending" (derived from the recoveries list), not "Recovering".
- **Site logos:** bundled locally and matched from the item's URL in the browser. **Never** fetch favicons from a third party or the backend: that leaks which sites are in someone's vault.

## Code map (`src/`)

```
api/       client.ts (cookie, CSRF, ApiError), endpoints.ts (one function per endpoint), types.ts (fixes generated nullables), schema.d.ts (generated)
crypto/    gatehouse.ts (Argon2id→HKDF, AES-GCM v1 envelopes, RSA-OAEP), argon2.worker.ts, vault-item.ts
passkey/   types.ts, real.ts (@simplewebauthn/browser v13 + PRF), mock.ts (persistent fake authenticator), index.ts
session/   session.ts (status: loading/signed-out/enrolling/locked/unlocked; vault key in module memory only), idle.ts, hooks.ts
vault/     vault.ts (decrypted items, sync by revision, VaultConflictError, trash)
flows/     sign-in, sign-up, devices, step-up (withStepUp), account, recovery (3 paths + not-me), admin (+ AUDIT_EVENTS)
mocks/     MSW handlers for every endpoint mirroring backend rules; db in localStorage; seed.ts
router/    paths.ts (incl. email-link routes), guards.tsx, routes/ (public, app, admin, index)
lib/       master-password rules, generator, clipboard, secure-store (IndexedDB), local-store, store, cn, error-message
styles/    tokens.css (@theme: every colour/radius/shadow/ease from the preview), base.css; fonts via @fontsource-variable
brand/     Mark, Logo, LogoBars, site-logos/ (registry of bundled Simple Icons, match.ts URL->logo, SiteLogo)
ui/        primitives, import from '@/ui': Button/IconButton/buttonClass, TextField/PasswordField/TextArea,
           Toggle, Slider, StrengthMeter/Ring, Notice, LoadingState, ErrorState, ScanBadge, Dialog, ConfirmDialog, toast, Avatar
features/  step-up/StepUpHost ("Confirm it's you", wired to setStepUpHandler), mock-faceid/ (lazy, mock only),
           clipboard/copy.ts (copy + countdown toast), auto-lock/useAutoLock
layouts/   auth/ (AuthLayout, AuthPanel = the card, its title is the h1), app/ (AppShell, sidebar/, PageHeader+PageBody, TabBar)
app/       Overlays.tsx (toaster, step-up, mock Face ID sheet), mounted in main.tsx
pages/     Placeholder.tsx, dev/ (UiGallery at /dev/ui, DevSignIn)
mocks/     kit.ts re-exports core/ (constants, context, sessions, webauthn, router, validate); handlers split by area
```

Mock sign-ins:
- `ama.owusu@thebridge.com` / `Kente-Lantern-Harbour-42` (staff)
- `kofi.mensah@thebridge.com` / `Baobab-Copper-Rainfall-17` (admin)

In the browser console: `gatehouseMock.inbox()`, `gatehouseMock.reset()`.

## Gotchas already learned

- **Library versions:**
  - React Router 8: `RouterProvider` comes from `react-router/dom`.
  - MSW 3: `onUnhandledFrame` (not `onUnhandledRequest`). The Vite plugin runs in `worker-only` mode.
  - TypeScript 6 with `erasableSyntaxOnly`: no constructor parameter properties.
  - `@simplewebauthn/browser` is pinned to v13 to match the backend.
- **Tests:**
  - Name them `*.test.ts` (the backend's Jest picks up `*.spec.ts` repo-wide).
  - Node-only tests use `tsconfig.test.json`.
- **Ports:** the owner's other projects occupy 5173/5174, so Vite moves to the next free port (don't pin it). Passkeys check the exact origin, so the backend `WEB_ORIGIN` must list those ports at integration.
- Vite 8 refuses to run two dev servers for the same project.
- PRF fallback: if no PRF at registration, `real.ts` asks the new passkey again locally. With no PRF at all, the device works but can't do Face ID recovery (`hasRecoveryBackup: false`).
- **Checking visuals:** headless Edge screenshots work:
  `msedge --headless=new --user-data-dir=<scratch> --window-size=1700,1100 --virtual-time-budget=9000 --screenshot=<png> <url>`
  The preview accepts `#screen=…&style=selected2&view=desktop|mobile&measure=1`.
  For the real app (clicks needed: sign-in, dialogs), drive headless Edge over CDP
  (`--remote-debugging-port`, `Runtime.evaluate` to click, `Page.captureScreenshot`). Scope clicks to the
  open `<dialog>` first, or a same-labelled button behind it gets clicked.
- **Tailwind:** the IDE suggests "canonical" classes (`w-[268px]` -> `w-67`); those are warnings only. Exact
  pixel values are kept on purpose so they read like the preview's CSS.
- **Simple Icons** titles aren't always the brand's spelling ("MailChimp"). Not in the set: AWS, Microsoft,
  Slack, LinkedIn, Canva, Adobe… (letter tile instead).

## Backend gaps (on hold; the owner said not to raise them now)

1. No endpoint to save a passkey's vault-key backup after registration (mostly worked around client-side).
2. No unlock-after-reload endpoint (we accept "sign in again").
3. No published list of audit event names (hard-coded in `flows/admin.ts`).

Also: Swagger marks nullable strings without a type (the generated types show `Record<string, never> | null`). `api/types.ts` papers over it.
