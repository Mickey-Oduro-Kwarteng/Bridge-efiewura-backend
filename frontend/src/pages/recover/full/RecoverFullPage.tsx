/**
 * /recover/full: lost the master password and every device. An admin approves.
 *  - no link, nothing pending: ask for the email (a link is sent);
 *  - from the link (?token=): this browser makes a one-off key and files the request;
 *  - pending (survives reloads: the key is kept in this browser): check every 30 seconds;
 *  - approved: new master password, then Face ID set-up on this device.
 */
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import {
  abandonFullRecovery,
  checkFullRecovery,
  completeFullRecovery,
  pendingFullRecovery,
  submitFullRecovery,
  type FullRecoveryCheck,
} from '@/flows/recovery'
import { AuthPanel } from '@/layouts'
import { errorMessage } from '@/lib/error-message'
import { useAction } from '@/lib/use-action'
import { paths } from '@/router/paths'
import { Button, LoadingState } from '@/ui'
import { EmailLinkStart } from '../EmailLinkStart'
import { Approved, Over, Waiting } from './FullRecoveryViews'
import { RecoveryStepper, type StepState } from './RecoveryStepper'

const POLL_MS = 30_000

// A link works once: React's development double-render must not file the request twice.
const submitting = new Map<string, ReturnType<typeof submitFullRecovery>>()
const submitOnce = (token: string) => {
  if (!submitting.has(token)) submitting.set(token, submitFullRecovery(token))
  return submitting.get(token)!
}

type View =
  | { kind: 'loading' }
  | { kind: 'start' }
  | { kind: 'failed'; message: string }
  | { kind: 'status'; check: FullRecoveryCheck; createdAt: string | null }

const STEPS: Record<string, StepState[]> = {
  pending_approval: ['done', 'now', 'todo', 'todo'],
  approved: ['done', 'done', 'now', 'todo'],
  rejected: ['done', 'fail', 'todo', 'todo'],
  expired: ['done', 'fail', 'todo', 'todo'],
}

export default function RecoverFullPage() {
  const token = useSearchParams()[0].get('token')
  const navigate = useNavigate()
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [checking, setChecking] = useState(false)

  const check = useCallback(async (createdAt: string | null) => {
    setChecking(true)
    try {
      setView({ kind: 'status', check: await checkFullRecovery(), createdAt })
    } catch (e) {
      setView({ kind: 'failed', message: errorMessage(e) })
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    let live = true
    const begin = token
      ? submitOnce(token).then(() => {
          navigate(paths.recoverFull, { replace: true }) // the token is spent: drop it from the address
          return new Date().toISOString()
        })
      : pendingFullRecovery().then((p) => p?.createdAt ?? null)
    begin.then(
      (createdAt) => {
        if (!live) return
        if (!token && createdAt === null) setView({ kind: 'start' })
        else void check(createdAt)
      },
      (e: unknown) => live && setView({ kind: 'failed', message: errorMessage(e) }),
    )
    return () => {
      live = false
    }
  }, [token, navigate, check])

  const pending = view.kind === 'status' && view.check.status === 'pending_approval'
  const createdAt = view.kind === 'status' ? view.createdAt : null
  useEffect(() => {
    if (!pending) return
    const t = setInterval(() => void check(createdAt), POLL_MS)
    return () => clearInterval(t)
  }, [pending, createdAt, check])

  const complete = useAction(async (password: string) => {
    await completeFullRecovery(password)
    navigate(paths.setupDevice, { replace: true })
  })
  const startAgain = async () => {
    await abandonFullRecovery()
    setView({ kind: 'start' })
  }

  if (view.kind === 'start') return <EmailLinkStart mode="full" />
  if (view.kind === 'loading') return <LoadingState label="Checking your request…" />
  if (view.kind === 'failed') {
    return (
      <AuthPanel title="Couldn’t check your request" lead={view.message}>
        <div className="grid gap-2.5">
          <Button size="lg" block onClick={() => void check(null)}>
            Try again
          </Button>
          <Button variant="ghost" block onClick={startAgain}>
            Start again
          </Button>
        </div>
      </AuthPanel>
    )
  }

  const { check: c } = view
  const again = (
    <Button size="lg" block onClick={startAgain}>
      Start again
    </Button>
  )
  return (
    <AuthPanel>
      <p className="text-muted -mt-1 mb-3 text-xs font-semibold tracking-[0.08em] uppercase">
        Full recovery
      </p>
      <RecoveryStepper states={STEPS[c.status] ?? ['done', 'done', 'done', 'todo']} />
      {c.status === 'pending_approval' && (
        <Waiting
          createdAt={createdAt}
          expiresAt={c.expiresAt}
          checking={checking}
          onCheck={() => void check(createdAt)}
        />
      )}
      {c.status === 'approved' && (
        <Approved onSubmit={complete.run} busy={complete.busy} error={complete.error} />
      )}
      {c.status === 'rejected' && (
        <Over
          title="Your request wasn't approved"
          reason={c.reason}
          text="An admin turned it down."
          action={again}
        />
      )}
      {c.status === 'expired' && (
        // The backend wipes a request's token when an admin rejects it, so "rejected" reads as
        // expired here; the reason only arrives by email. Say both possibilities.
        <Over
          title="This request has ended"
          text="It was turned down by an admin, or it ran out of time (requests last 48 hours). If it was turned down, the email we sent you says why. You can start a new one."
          action={again}
        />
      )}
      {c.status === 'completed' && (
        <Over
          title="This recovery is finished"
          text="Sign in with your new master password."
          action={
            <Button size="lg" block onClick={() => navigate(paths.signIn)}>
              Sign in
            </Button>
          }
        />
      )}
    </AuthPanel>
  )
}
