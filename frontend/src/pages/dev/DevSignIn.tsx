/**
 * MOCK API ONLY: one-click sign-in with the seeded accounts, through the real flow (password,
 * then the emailed code, read from the mock inbox).
 */
import { useState } from 'react'
import { ArrowRight, Lock, LogIn } from 'lucide-react'
import { Link } from 'react-router'
import { api } from '@/api/endpoints'
import { env } from '@/config/env'
import { signInPassword } from '@/flows/sign-in'
import { errorMessage } from '@/lib/error-message'
import { paths } from '@/router/paths'
import { useSession } from '@/session/hooks'
import { lock, signOut } from '@/session/session'
import { Button, buttonClass, Notice } from '@/ui'
import { Row, Section } from './Section'

const ACCOUNTS = [
  {
    label: 'Ama Owusu (staff)',
    email: 'ama.owusu@thebridge.com',
    password: 'Kente-Lantern-Harbour-42',
  },
  {
    label: 'Kofi Mensah (admin)',
    email: 'kofi.mensah@thebridge.com',
    password: 'Baobab-Copper-Rainfall-17',
  },
]

export function DevSignIn() {
  const { status, user } = useSession()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!env.mockApi) return null

  async function signIn(email: string, password: string) {
    setBusy(email)
    setError(null)
    try {
      const step = await signInPassword(email, password)
      const mails = await api.system.devInbox() // newest first
      const code = mails
        .filter((m) => m.to === email)
        .map((m) => m.text.match(/^\s+(\d{6})\s*$/m)?.[1])
        .find(Boolean)
      if (!code) throw new Error('No code in the mock inbox.')
      await step.submitCode(code)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Section
      title="Try the app shell"
      note="Mock API only. Signs in through the real flow (password, then the code from the mock inbox)."
    >
      {status === 'unlocked' && user ? (
        <Row>
          <span className="text-ink-2 text-sm">
            Signed in as <b className="text-ink">{user.name}</b>.
          </span>
          <Link to={paths.vault} className={buttonClass({})}>
            Open the app <ArrowRight />
          </Link>
          <Button variant="secondary" onClick={lock}>
            <Lock /> Lock
          </Button>
          <Button variant="ghost" onClick={() => void signOut()}>
            Sign out
          </Button>
        </Row>
      ) : (
        <Row>
          {ACCOUNTS.map((a) => (
            <Button
              key={a.email}
              variant="secondary"
              loading={busy === a.email}
              disabled={!!busy || status === 'loading'}
              onClick={() => signIn(a.email, a.password)}
            >
              {busy !== a.email && <LogIn />}
              {a.label}
            </Button>
          ))}
        </Row>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
    </Section>
  )
}
