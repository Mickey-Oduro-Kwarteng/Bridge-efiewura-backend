# Bridge Gatehouse demo script

About 10 minutes, eight steps. Each step has what to do, what to say, and what to point at.
If the frontend isn't ready, or something breaks on stage, run the backend demo instead: it walks the same eight
steps against the live API and prints each result (see "Backup plan").

## Before the demo (15 minutes)

1. Start the database (`docker start gatehouse-db`) and the API (`npm run start:dev`).
   Check http://localhost:3000/api/v1/health/ready shows `"db":{"status":"up"}`.
2. In `.env`: `NODE_ENV=development`. Add `DEV_INBOX=true` if you'll show emails from the local inbox.
3. Create the admin account in advance: sign up as yourself, register Face ID, then
   `npm run make-admin -- you@thebridge.com`.
4. Have a second person's account ready for step 7. A colleague, or a second browser profile signed up as "Ama".
5. Open three tabs: the app, the local inbox (`/api/v1/dev/inbox`, or Mailpit at http://localhost:8025), and a
   database window (psql, or pgAdmin on `gatehouse`).
6. Do a full run-through once: `npm run demo -- --no-pause`. It takes about 20 seconds.

## The eight steps

| # | Do | Say | Point at |
| --- | --- | --- | --- |
| 1 | Try to sign up with a Gmail address. | "Only TheBridge staff can create a vault." | The refusal message. |
| 2 | Sign up with a work email, open the emailed link, set a master password, register Face ID. | "The link works once and expires in 15 minutes. The master password never leaves this browser: the server gets a proof derived from it, and hashes that again." | The account only works once Face ID is set up. |
| 3 | Add three passwords (Payroll, AWS, Mailchimp), then search for "aws". | "Everything is encrypted here, in the browser, before it's sent. Search runs in the browser too, because the server can't read anything to search." | The list, and the search result. |
| 4 | Sign out. Sign in: enter the password, then do Face ID. Optionally use a phone via the QR code. | "The password alone opens nothing. It's always two steps." | The Face ID prompt after the password. |
| 5 | Sign out. Type a wrong password five times, then the right one. | "Five failures lock sign-in for 15 minutes, even for the right password. Unknown emails behave exactly the same, so nobody can probe who has an account." | The lockout message with the time. |
| 6 | "Forgot password" → Face ID → set a new master password → sign in. | "Face ID unlocks a backup of the vault key that only this device can open. Every saved password is still here. I and IT get an email with a 'This wasn't me' link." | The three items are still there. The alert email. |
| 7 | As admin: find Ama, press Disable. Show Ama's screen. | "An admin can stop an account instantly: every session ends on the next click. Admins can't read anyone's vault. There's nothing to read." | Ama is signed out. The admin details page has no vault data. |
| 8 | In the database window: `SELECT encrypted_data FROM vault_item LIMIT 3;` | "This is everything the server holds. Even with the whole database, nobody can read a password without that person's master password or device." | The `v1.…` ciphertext. `auth_hash` starts with `$argon2id$`. |

## Likely questions

- **What if someone loses their phone?** If they know their password, an emailed link plus the password lets them
  add a new device. If they've lost the password and every device, an admin approves a full recovery with the
  company recovery key, after checking with them in person. The admin never sees the vault.
- **What if the database leaks?** It holds ciphertext, Argon2id hashes of password proofs, and keys that are
  themselves encrypted. None of it signs anyone in or opens a vault.
- **Can IT read my passwords?** No. Admins can disable, unlock and sign people out, and approve recoveries. No
  admin screen or endpoint returns vault data. A test checks this on every run.
- **Is it tested?** 97 automated tests: unit tests, plus end-to-end tests against a real database. Plus a security
  review with attack probes. Details are in the review doc.

## Backup plan: the backend demo

If the frontend isn't ready, run this in a second terminal while the API is running (with `DEV_INBOX=true`):

```bash
npm run demo            # pauses before each step: press Enter
npm run demo -- --no-pause
```

It plays Face ID with a software passkey and prints each request and result, step by step. Use the "Say" column
above as you go. It creates throwaway `demo.*` accounts; disable them afterwards from the admin screen.
