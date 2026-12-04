/**
 * End-to-end: every user flow, run against the mock API (MSW in Node). Sign-in codes are read
 * from the mock inbox, as a person would read their email. This is the same path the pages take,
 * so when these pass, the core logic works; and when the real backend is plugged in, these flows
 * are what gets exercised.
 */
import { setupServer } from 'msw/node'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { csrf, setApiBaseUrl } from '@/api/client'
import { api } from '@/api/endpoints'
import { ApiError, isApiError } from '@/api/errors'
import { localStore } from '@/lib/local-store'
import { DB_KEY, loadDb, saveDb, type MockDb } from '@/mocks/db'
import { handlers } from '@/mocks/handlers'
import { setMockLatency } from '@/mocks/kit'
import { buildSeed, SEED_ACCOUNTS } from '@/mocks/seed'
import { SAMPLE_ITEMS } from '@/mocks/seed-data'
import { getVaultKey, sessionStore, signOut, bootstrap } from '@/session/session'
import {
  addItem,
  listTrash,
  loadVault,
  overwrite,
  restoreItem,
  syncVault,
  trashItem,
  updateItem,
  vaultStore,
  VaultConflictError,
  deleteForever,
} from '@/vault/vault'
import { changeMasterPassword, listSessions } from './account'
import { approveRecovery, listRecoveries, listStaff, rejectRecovery, setStaffActive } from './admin'
import {
  checkFullRecovery,
  completeFullRecovery,
  pendingFullRecovery,
  reportNotMe,
  startFullRecovery,
  submitFullRecovery,
} from './recovery'
import { signInPassword } from './sign-in'
import { checkSignupLink, createAccount, startSignup } from './sign-up'
import { setStepUpHandler, StepUpCancelledError } from './step-up'

const [AMA, KOFI] = SEED_ACCOUNTS
const server = setupServer(...handlers)

let seed: MockDb
let stepUps = 0

beforeAll(async () => {
  server.listen({ onUnhandledFrame: 'error' })
  setApiBaseUrl('http://localhost/api/v1')
  setMockLatency(0, 0)
  // Seeding costs real Argon2id and RSA key generation: do it once, restore it before each test.
  seed = structuredClone(await buildSeed())
})

afterAll(() => server.close())

beforeEach(() => {
  vi.useRealTimers()
  saveDb(structuredClone(seed))
  csrf.set(null)
  sessionStore.set({ status: 'signed-out', user: null, config: null, signedOutReason: null })
  // "Confirm it's you": the person reads the code from their email and types it in.
  stepUps = 0
  setStepUpHandler(async (check) => {
    stepUps++
    await check.send()
    await check.verify(await codeFromInbox(sessionStore.get().user!.email))
  })
})

/** The newest 6-digit code emailed to `to`. */
async function codeFromInbox(to: string): Promise<string> {
  const mails = await api.system.devInbox()
  const code = mails
    .filter((m) => m.to === to)
    .map((m) => m.text.match(/^\s+(\d{6})\s*$/m)?.[1])
    .find(Boolean)
  if (!code) throw new Error(`No code for ${to}`)
  return code
}

async function signIn(email: string, password: string) {
  const step = await signInPassword(email, password)
  await step.submitCode(await codeFromInbox(email))
}

/** The link in the latest email to `to`, as its token. */
async function tokenFromInbox(to: string, path: string): Promise<string> {
  const mails = await api.system.devInbox()
  const mail = mails.find((m) => m.to === to && m.text.includes(path))
  const token = mail?.text.match(/token=([A-Za-z0-9_-]+)/)?.[1]
  if (!token) throw new Error(`No ${path} link for ${to}`)
  return token
}

const sites = () => vaultStore.get().items.map((i) => i.data?.site)

/** Moves the clock on, e.g. past the 5-minute step-up window. Only Date is faked. */
function advanceSeconds(s: number) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(Date.now() + s * 1000)
}
const advanceMinutes = (m: number) => advanceSeconds(m * 60)

describe('sign-in', () => {
  it('password then the emailed code opens the vault and decrypts every item', async () => {
    await signIn(AMA.email, AMA.password)
    expect(sessionStore.get()).toMatchObject({
      status: 'unlocked',
      user: { email: AMA.email, role: 'staff' },
    })
    expect(getVaultKey()).toHaveLength(32)
    await loadVault()
    expect(sites()).toEqual([
      'AWS console',
      'BluePOS merchant admin',
      'Figma',
      'GitHub',
      'Mailchimp',
      'Office Wi-Fi',
      'Payroll (Sage)',
      'SMS Blue gateway',
    ])
  })

  it('the password alone opens nothing', async () => {
    await signInPassword(AMA.email, AMA.password)
    await expect(api.vault.list()).rejects.toMatchObject({ code: 'SESSION_STAGE' })
  })

  it('a wrong password and an unknown email give the same error', async () => {
    const wrong = await signInPassword(AMA.email, 'not-the-password-at-all').catch((e) => e)
    const unknown = await signInPassword('nobody@thebridge.com', 'not-the-password-at-all').catch(
      (e) => e,
    )
    expect(wrong).toBeInstanceOf(ApiError)
    expect([wrong.code, wrong.message]).toEqual([unknown.code, unknown.message])
  })

  it('locks after 5 failures, even for the right password', async () => {
    for (let i = 0; i < 4; i++) {
      await expect(signInPassword(AMA.email, `wrong-password-${i}xx`)).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS',
      })
    }
    const locked = await signInPassword(AMA.email, 'wrong-password-4xx').catch((e) => e)
    expect(locked.code).toBe('ACCOUNT_LOCKED')
    expect(locked.retryAfter.getTime()).toBeGreaterThan(Date.now())
    await expect(signInPassword(AMA.email, AMA.password)).rejects.toMatchObject({
      code: 'ACCOUNT_LOCKED',
    })
  })

  it('emails a code with where it went; a wrong code can be retried', async () => {
    const step = await signInPassword(AMA.email, AMA.password)
    expect(step.sent).toEqual({
      sentTo: 'am***@thebridge.com',
      expiresInMinutes: 10,
      resendAfterSeconds: 30,
    })
    const right = await codeFromInbox(AMA.email)
    const wrong = right === '000000' ? '111111' : '000000'
    const e = await step.submitCode(wrong).catch((x) => x)
    expect(e).toMatchObject({ code: 'OTP_INVALID', triesLeft: 4 })
    await step.submitCode(right)
    expect(sessionStore.get().status).toBe('unlocked')
  })

  it('five wrong codes lock sign-in and end the half-finished session', async () => {
    const step = await signInPassword(AMA.email, AMA.password)
    const right = await codeFromInbox(AMA.email)
    const wrong = right === '000000' ? '111111' : '000000'
    for (let i = 0; i < 4; i++)
      await expect(step.submitCode(wrong)).rejects.toMatchObject({ code: 'OTP_INVALID' })
    await expect(step.submitCode(wrong)).rejects.toMatchObject({ code: 'ACCOUNT_LOCKED' })
    await expect(step.submitCode(right)).rejects.toMatchObject({ code: 'NOT_SIGNED_IN' })
  })

  it('a new code waits 30 seconds, then replaces the old one', async () => {
    const step = await signInPassword(AMA.email, AMA.password)
    const first = await codeFromInbox(AMA.email)
    const e = await step.resend().catch((x) => x)
    expect(e).toMatchObject({ code: 'OTP_COOLDOWN' })
    expect(e.retryAfterSeconds).toBeGreaterThan(0)

    advanceSeconds(31)
    await step.resend()
    const second = await codeFromInbox(AMA.email)
    if (first !== second)
      await expect(step.submitCode(first)).rejects.toMatchObject({ code: 'OTP_INVALID' })
    await step.submitCode(second)
    expect(sessionStore.get().status).toBe('unlocked')
  })

  it('a reload between the password and the code means starting again', async () => {
    await signInPassword(AMA.email, AMA.password)
    csrf.set(null)
    await bootstrap()
    expect(sessionStore.get()).toMatchObject({
      status: 'signed-out',
      signedOutReason: 'unfinished-sign-in',
    })
  })

  it('after a reload the session is still there but the vault is locked; signing in again opens it', async () => {
    await signIn(AMA.email, AMA.password)
    csrf.set(null) // what a reload loses, along with the vault key
    await bootstrap()
    expect(sessionStore.get()).toMatchObject({ status: 'locked', user: { email: AMA.email } })
    expect(getVaultKey()).toBeNull()
    await signIn(AMA.email, AMA.password)
    expect(sessionStore.get().status).toBe('unlocked')
  })
})

describe('sign-up', () => {
  it('email link, master password, straight in; then the new vault works and survives sign-out', async () => {
    await expect(startSignup('Esi Mensah', 'esi@gmail.com')).rejects.toMatchObject({
      code: 'EMAIL_DOMAIN',
    })
    await startSignup('Esi Mensah', 'Esi.Mensah@thebridge.com')
    const token = await tokenFromInbox('esi.mensah@thebridge.com', '/signup/confirm')
    const info = await checkSignupLink(token)
    expect(info).toMatchObject({ email: 'esi.mensah@thebridge.com', name: 'Esi Mensah' })

    await createAccount(token, info, 'Shea-Butter-Lagoon-88')
    expect(sessionStore.get()).toMatchObject({
      status: 'unlocked',
      user: { email: 'esi.mensah@thebridge.com', role: 'staff' },
    })

    await loadVault()
    await addItem({ site: 'Slack', url: '', username: 'esi', password: 'pw-123', notes: '' })
    await signOut()
    expect(sessionStore.get().status).toBe('signed-out')

    await signIn('esi.mensah@thebridge.com', 'Shea-Butter-Lagoon-88')
    await loadVault()
    expect(sites()).toEqual(['Slack'])
    // The link works once.
    await expect(checkSignupLink(token)).rejects.toMatchObject({ code: 'LINK_INVALID' })
  })
})

describe('vault', () => {
  beforeEach(async () => {
    await signIn(AMA.email, AMA.password)
    await loadVault()
  })

  it('adds, edits, trashes, restores and deletes for good', async () => {
    const added = await addItem({
      site: 'Notion',
      url: 'https://notion.so',
      username: 'ama',
      password: 'nt-pass',
      notes: '',
    })
    expect(sites()).toContain('Notion')
    const edited = await updateItem(added.id, { ...added.data!, password: 'new-nt-pass' })
    expect(edited.revision).toBeGreaterThan(added.revision)

    const { purgeAfter } = await trashItem(added.id)
    expect(new Date(purgeAfter).getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000)
    expect(sites()).not.toContain('Notion')
    const inTrash = await listTrash()
    expect(inTrash.find((t) => t.id === added.id)?.data?.password).toBe('new-nt-pass')
    expect(inTrash.map((t) => t.data?.site)).toEqual(expect.arrayContaining(['Dropbox', 'Trello'])) // seeded

    await restoreItem(added.id)
    expect(sites()).toContain('Notion')
    await trashItem(added.id)
    await deleteForever(added.id)
    expect((await listTrash()).some((t) => t.id === added.id)).toBe(false)
  })

  it('a save that lost a race shows both versions, and "keep mine" wins', async () => {
    const item = vaultStore.get().items[0]
    // Another device saves first (same key, older revision on our side).
    const { encryptItem } = await import('@/crypto/vault-item')
    await api.vault.update(item.id, {
      encryptedData: await encryptItem(getVaultKey()!, { ...item.data!, notes: 'from phone' }),
      revision: item.revision,
    })

    const conflict = await updateItem(
      item.id,
      { ...item.data!, notes: 'from laptop' },
      item.revision,
    ).catch((e) => e)
    expect(conflict).toBeInstanceOf(VaultConflictError)
    expect(conflict.latest.data.notes).toBe('from phone')
    const saved = await overwrite(conflict)
    expect(saved.data?.notes).toBe('from laptop')
  })

  it('sync picks up changes made elsewhere, deletions included', async () => {
    const [first] = vaultStore.get().items
    await api.vault.remove(first.id) // "another device"
    await syncVault()
    expect(vaultStore.get().items.find((i) => i.id === first.id)).toBeUndefined()
  })

  it('search runs locally', async () => {
    const { searchItems } = await import('@/vault/vault')
    expect(searchItems(vaultStore.get().items, 'aws').map((i) => i.data?.site)).toEqual([
      'AWS console',
    ])
  })

  it('locking forgets the decrypted items', async () => {
    await signOut()
    expect(vaultStore.get()).toMatchObject({ status: 'idle', items: [] })
  })
})

describe('emailed-code step-up and account', () => {
  it('changing the password asks for a code when the last check is over 5 minutes old', async () => {
    await signIn(AMA.email, AMA.password)
    advanceMinutes(6)
    const res = await changeMasterPassword(AMA.password, 'Mango-Harmattan-Drum-31')
    expect(stepUps).toBe(1)
    expect(res.ok).toBe(true)

    await signOut()
    await expect(signInPassword(AMA.email, AMA.password)).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    })
    await signIn(AMA.email, 'Mango-Harmattan-Drum-31')
    await loadVault()
    expect(vaultStore.get().items).toHaveLength(SAMPLE_ITEMS.length) // same vault key, everything still readable
  })

  it('no code is asked for within 5 minutes of signing in', async () => {
    await signIn(AMA.email, AMA.password)
    await changeMasterPassword(AMA.password, 'Mango-Harmattan-Drum-31')
    expect(stepUps).toBe(0)
  })

  it('"Not now" abandons the change', async () => {
    await signIn(AMA.email, AMA.password)
    advanceMinutes(6)
    setStepUpHandler(() => Promise.reject(new StepUpCancelledError()))
    await expect(
      changeMasterPassword(AMA.password, 'Mango-Harmattan-Drum-31'),
    ).rejects.toBeInstanceOf(StepUpCancelledError)
  })

  it('lists sessions with the current one marked', async () => {
    await signIn(AMA.email, AMA.password)
    const sessions = await listSessions()
    expect(sessions.filter((s) => s.current)).toHaveLength(1)
  })
})

describe('recovery', () => {
  it('forgot password: an admin approves; this browser opens the vault key and sets a new password', async () => {
    await startFullRecovery(AMA.email)
    const token = await tokenFromInbox(AMA.email, '/recover/full')
    await submitFullRecovery(token)
    expect(await pendingFullRecovery()).not.toBeNull()
    expect((await checkFullRecovery()).status).toBe('pending_approval')

    // Kofi (admin) approves from his own session.
    await signIn(KOFI.email, KOFI.password)
    const pending = await listRecoveries()
    const amaRequest = pending.find((r) => r.email === AMA.email)!
    await approveRecovery(amaRequest.id)
    await signOut()

    // Back in Ama's browser.
    expect((await checkFullRecovery()).status).toBe('approved')
    await completeFullRecovery('Kenkey-Ocean-Lantern-29')
    expect(sessionStore.get()).toMatchObject({
      status: 'signed-out',
      signedOutReason: 'password-changed',
    })
    expect(await pendingFullRecovery()).toBeNull()

    // Then a normal sign-in with the new password and a code: every item survives.
    await signIn(AMA.email, 'Kenkey-Ocean-Lantern-29')
    await loadVault()
    expect(vaultStore.get().items).toHaveLength(SAMPLE_ITEMS.length)
    expect(vaultStore.get().items.every((i) => i.data !== null)).toBe(true)
  })

  it("a rejected request says so, with the admin's reason", async () => {
    await startFullRecovery(AMA.email)
    await submitFullRecovery(await tokenFromInbox(AMA.email, '/recover/full'))
    await signIn(KOFI.email, KOFI.password)
    const request = (await listRecoveries()).find((r) => r.email === AMA.email)!
    await rejectRecovery(request.id, 'Could not reach you by phone')
    await signOut()

    expect(await checkFullRecovery()).toMatchObject({
      status: 'rejected',
      reason: 'Could not reach you by phone',
    })
    expect(await pendingFullRecovery()).toBeNull()
  })

  it('an admin cannot approve their own recovery', async () => {
    await startFullRecovery(KOFI.email)
    await submitFullRecovery(await tokenFromInbox(KOFI.email, '/recover/full'))
    await signIn(KOFI.email, KOFI.password)
    const own = (await listRecoveries()).find((r) => r.email === KOFI.email)!
    await expect(approveRecovery(own.id)).rejects.toMatchObject({ code: 'SELF_APPROVAL' })
  })

  it('"This wasn\'t me" signs the account out everywhere', async () => {
    await signIn(AMA.email, AMA.password)
    advanceMinutes(6)
    await changeMasterPassword(AMA.password, 'Mango-Harmattan-Drum-31') // sends an alert with the link
    const token = await tokenFromInbox(AMA.email, '/security/not-me')
    const res = await reportNotMe(token)
    expect(res.ended).toBeGreaterThanOrEqual(1)
    await expect(api.account.me()).rejects.toMatchObject({ code: 'NOT_SIGNED_IN' })
    expect(sessionStore.get()).toMatchObject({
      status: 'signed-out',
      signedOutReason: 'session-ended',
    })
  })
})

describe('admin', () => {
  it('disabling someone ends their session; staff see no vault data', async () => {
    await signIn(KOFI.email, KOFI.password)
    const staff = await listStaff({ q: 'ama' })
    expect(staff.items).toHaveLength(1)
    expect(JSON.stringify(staff)).not.toMatch(/wrappedKey|authProof|encryptedData|salt/)
    await setStaffActive(staff.items[0].id, false)
    await signOut()
    await expect(signInPassword(AMA.email, AMA.password)).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    })
  })

  it('staff are refused admin routes', async () => {
    await signIn(AMA.email, AMA.password)
    const e = await listStaff().catch((x) => x)
    expect(isApiError(e, 'FORBIDDEN')).toBe(true)
  })
})

describe('mock database', () => {
  it('persists in storage like the real server would', () => {
    expect(localStore.read(DB_KEY)).not.toBeNull()
    expect(loadDb()?.users.length).toBeGreaterThanOrEqual(5)
  })
})
