# Bridge Gatehouse demo script

About 10 minutes, eight steps. Each step has what to do, what to say, and what to point at.
If the frontend isn't ready, or something breaks on stage, run the backend demo instead: it walks the same eight
steps against the live API and prints each result (see "Backup plan").

## Before the demo (15 minutes)

1. Start the database (`docker start gatehouse-db`) and the API (`npm run start:dev`).
   Check http://localhost:3000/api/v1/health/ready shows `"db":{"status":"up"}`.
2. In `.env`: `NODE_ENV=development`. Sign-in codes arrive by email, so either set real email up, or set `DEV_INBOX=true`
   and keep the local inbox open. Set up the company recovery key (README, "Recovery-key service") for step 6.
3. Create the admin account in advance: sign up as yourself, then `npm run make-admin -- you@thebridge.com`.
4. Have a second person's account ready for step 7. A colleague, or a second browser profile signed up as "Ama".
5. Open three tabs: the app, the local inbox (`/api/v1/dev/inbox`, or Mailpit at http://localhost:8025), and a
   database window (psql, or pgAdmin on `gatehouse`).
6. Do a full run-through once: `npm run demo -- --no-pause`. It takes about 20 seconds.
7. The person signing in during the demo needs their mailbox open on a second screen or phone for the code.

## The eight steps

| # | Do | Say | Point at |
| --- | --- | --- | --- |
| 1 | Try to sign up with a Gmail address. | "Only TheBridge staff can create a vault." | The refusal message. |
| 2 | Sign up with a work email, open the emailed link, set a master password. | "The link works once and expires in 15 minutes. The master password never leaves this browser: the server gets a proof derived from it, and hashes that again." | Signed in straight away: the link proved the mailbox. |
| 3 | Add three passwords (Payroll, AWS, Mailchimp), then search for "aws". | "Everything is encrypted here, in the browser, before it's sent. Search runs in the browser too, because the server can't read anything to search." | The list, and the search result. |
| 4 | Sign out. Sign in: enter the password, then the 6-digit code from the email. | "The password alone opens nothing. It's always two steps. The code works once, for 10 minutes, and only in this browser. If you ever get a code you didn't ask for, someone has your password: the email has a 'This wasn't me' button." | The code box after the password; the code email. |
| 5 | Sign out. Type a wrong password five times, then the right one. | "Five failures lock sign-in for 15 minutes, even for the right password. Unknown emails behave exactly the same, so nobody can probe who has an account." | The lockout message with the time. |
| 6 | "Forgot password" → open the emailed link → an admin approves (second browser) → set a new master password → sign in with a code. | "The admin checks with me by phone, then approves. A separate service re-encrypts my vault key to a key that only exists in my browser, so the admin never sees it. Every saved password is still here. I and IT get an email with a 'This wasn't me' link." | The three items are still there. The alert email. |
| 7 | As admin: find Ama, press Disable. Show Ama's screen. | "An admin can stop an account instantly: every session ends on the next click. Admins can't read anyone's vault. There's nothing to read." | Ama is signed out. The admin details page has no vault data. |
| 8 | In the database window: `SELECT encrypted_data FROM vault_item LIMIT 3;` | "This is everything the server holds. Even with the whole database, nobody can read a password without that person's master password." | The `v1.…` ciphertext. `auth_hash` starts with `$argon2id$`. |

## Likely questions

- **What if someone loses their phone?** Nothing changes: codes go to their work email, which they can read anywhere.
- **What if they forget their master password?** An admin approves a recovery with the company recovery key, after
  checking with them in person or by phone. The admin never sees the vault.
- **What if someone gets into their email?** They'd still need the master password. The code is the second factor,
  not a replacement for the password.
- **What if the database leaks?** It holds ciphertext, Argon2id hashes of password proofs, and keys that are
  themselves encrypted. None of it signs anyone in or opens a vault. Emailed codes are stored only as HMACs.
- **Can IT read my passwords?** No. Admins can disable, unlock and sign people out, and approve recoveries. No
  admin screen or endpoint returns vault data. A test checks this on every run.
- **Is it tested?** 98 automated tests: unit tests, plus end-to-end tests against a real database. Plus a security
  review with attack probes. Details are in the review doc.

## Backup plan: the backend demo

If the frontend isn't ready, run this in a second terminal while the API is running (with `DEV_INBOX=true`):

```bash
npm run demo            # pauses before each step: press Enter
npm run demo -- --no-pause
```

It reads emailed links and codes from the dev inbox and prints each request and result, step by step. Use the "Say" column
above as you go. It creates throwaway `demo.*` accounts; disable them afterwards from the admin screen.
