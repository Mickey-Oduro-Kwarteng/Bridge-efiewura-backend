/**
 * MOCK API ONLY: one-click sign-in with the seeded accounts, through the real flow (password,
 * then Face ID). Lets the app shell be reviewed before the sign-in page exists (phase 2).
 */
import { useState } from 'react'
import { ArrowRight, Lock, LogIn } from 'lucide-react'
import { Link } from 'react-router'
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
      await step.completeWithPasskey() // the simulated Face ID sheet appears
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Section
      title="Try the app shell"
      note="Mock API only. Signs in through the real flow (password, then the simulated Face ID sheet)."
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
