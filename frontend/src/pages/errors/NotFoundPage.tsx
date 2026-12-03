/** A wrong or old link. Back to the vault if signed in, to sign-in otherwise. */
import { LogIn, Vault } from 'lucide-react'
import { Link } from 'react-router'
import { AuthPanel } from '@/layouts'
import { paths } from '@/router/paths'
import { useSession } from '@/session/hooks'
import { buttonClass } from '@/ui'

export default function NotFoundPage() {
  const { status } = useSession()
  const signedIn = status === 'unlocked' || status === 'locked'
  return (
    <AuthPanel
      centered
      media={
        <p
          aria-hidden="true"
          className="font-display text-brand mb-2 text-[68px] leading-none font-black tracking-[-4px] md:text-[84px]"
        >
          404
        </p>
      }
      title="This page doesn't exist"
      lead={
        signedIn
          ? 'The link may be old or mistyped. Your vault is fine.'
          : 'The link may be old or mistyped.'
      }
    >
      <Link
        to={signedIn ? paths.vault : paths.signIn}
        className={buttonClass({ size: 'lg', block: true })}
      >
        {signedIn ? <Vault /> : <LogIn />}
        {signedIn ? 'Go to my vault' : 'Go to sign in'}
      </Link>
    </AuthPanel>
  )
}
