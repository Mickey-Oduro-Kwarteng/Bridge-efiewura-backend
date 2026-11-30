/**
 * Starts the mock API in the browser (VITE_API_MOCK=true). Requests to /api/v1/* are answered
 * by the handlers; everything else goes to the network as usual.
 *
 * In the browser console:
 *   gatehouseMock.reset()     wipe and re-seed the mock data (and the mock passkeys)
 *   gatehouseMock.inbox()     the last emails, with their links
 *   gatehouseMock.accounts    seeded sign-ins
 */
import { setupWorker } from 'msw/browser'
import { mockCredentials } from '@/passkey/mock'
import { DB_KEY, loadDb } from './db'
import { handlers } from './handlers'
import { localStore } from '@/lib/local-store'
import { ensureSeeded, SEED_ACCOUNTS } from './seed'

export async function startMockApi() {
  const worker = setupWorker(...handlers)
  await worker.start({
    serviceWorker: { url: '/mockServiceWorker.js' },
    onUnhandledFrame: 'bypass',
    quiet: true,
  })
  // Seed up front (about a second: real Argon2id for the sample accounts) instead of on the first request.
  await ensureSeeded(loadDb())

  const tools = {
    accounts: SEED_ACCOUNTS,
    async reset() {
      localStore.remove(DB_KEY)
      mockCredentials.clear()
      await ensureSeeded(null)
      location.reload()
    },
    inbox() {
      const mails = [...(loadDb()?.mails ?? [])].reverse().slice(0, 10)
      console.table(
        mails.map((m) => ({
          to: m.to,
          subject: m.subject,
          link: m.text.match(/https?:\/\/\S+token=\S+/)?.[0] ?? '',
        })),
      )
      return mails
    },
    db: () => loadDb(),
  }
  ;(window as unknown as { gatehouseMock: typeof tools }).gatehouseMock = tools
  console.info(
    '[mock api] On. Try gatehouseMock.accounts, gatehouseMock.inbox(), gatehouseMock.reset()',
  )
}
