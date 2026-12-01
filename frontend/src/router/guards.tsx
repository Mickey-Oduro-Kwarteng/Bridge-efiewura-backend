/**
 * Route guards, by session status (see session/session.ts):
 *  - RequireUnlocked: signed in with the vault open. Locked -> sign in again; signed out -> sign in.
 *  - RequireAdmin:    and an admin.
 *  - RequireEnrolling: in the middle of setting up Face ID (sign-up or recovery).
 *  - PublicOnly:      sign-in/sign-up pages; someone already in goes to the vault.
 */
import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { AuthLayout } from '@/layouts/auth/AuthLayout'
import UnsupportedPage from '@/pages/errors/UnsupportedPage'
import { passkeysSupported } from '@/passkey'
import { useSession } from '@/session/hooks'
import { LoadingState } from '@/ui'
import { paths } from './paths'

const Splash = () => <LoadingState fullScreen />

export function RequireUnlocked({ children }: { children?: ReactNode }) {
  const { status } = useSession()
  const location = useLocation()
  if (status === 'loading') return <Splash />
  if (status === 'enrolling') return <Navigate to={paths.setupDevice} replace />
  if (status !== 'unlocked') {
    return (
      <Navigate to={paths.signIn} replace state={{ from: location.pathname + location.search }} />
    )
  }
  return children ?? <Outlet />
}

export function RequireAdmin({ children }: { children?: ReactNode }) {
  const { user } = useSession()
  if (user?.role !== 'admin') return <Navigate to={paths.vault} replace />
  return children ?? <Outlet />
}

export function RequireEnrolling({ children }: { children?: ReactNode }) {
  const { status } = useSession()
  if (status === 'loading') return <Splash />
  if (status === 'unlocked') return <Navigate to={paths.vault} replace />
  if (status !== 'enrolling') return <Navigate to={paths.signIn} replace />
  return children ?? <Outlet />
}

export function PublicOnly({ children }: { children?: ReactNode }) {
  const { status } = useSession()
  const location = useLocation()
  if (status === 'loading') return <Splash />
  if (status === 'unlocked') {
    // Back to the page that sent them to sign in, if any.
    const from = (location.state as { from?: string } | null)?.from ?? ''
    const safe = from.startsWith('/') && !from.startsWith('//') // never another site
    return <Navigate to={safe ? from : paths.vault} replace />
  }
  return children ?? <Outlet />
}

/** "/" goes wherever makes sense for the current status. */
export function HomeRedirect() {
  const { status } = useSession()
  if (status === 'loading') return <Splash />
  if (status === 'unlocked') return <Navigate to={paths.vault} replace />
  if (status === 'enrolling') return <Navigate to={paths.setupDevice} replace />
  return <Navigate to={paths.signIn} replace />
}

/** Every page that needs Face ID: a browser without passkeys gets an explanation instead. */
export function PasskeyGate() {
  if (!passkeysSupported()) {
    return (
      <AuthLayout>
        <UnsupportedPage />
      </AuthLayout>
    )
  }
  return <Outlet />
}
