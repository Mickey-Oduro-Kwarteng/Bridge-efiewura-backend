/** The sign-up link can't be used: expired, already used, not valid, or the account exists. */
import { Link2Off, MailWarning } from 'lucide-react'
import { Link } from 'react-router'
import { isApiError } from '@/api/errors'
import { AuthPanel } from '@/layouts'
import { errorMessage } from '@/lib/error-message'
import { paths } from '@/router/paths'
import { BigIcon, buttonClass } from '@/ui'

export function LinkProblem({ error }: { error: unknown }) {
  const expired = isApiError(error, 'LINK_EXPIRED')
  const exists = isApiError(error, 'ACCOUNT_EXISTS')
  const email = isApiError(error) && typeof error.data.email === 'string' ? error.data.email : ''

  const title = expired
    ? 'This link has expired'
    : exists
      ? 'You already have a vault'
      : "This link can't be used"
  const text = expired
    ? 'Links work for 15 minutes. We can send you a new one.'
    : exists
      ? 'An account with this email already exists. Sign in instead.'
      : error
        ? errorMessage(error)
        : 'The link is missing part of its address. Open it again from the email, or start again.'

  return (
    <AuthPanel
      centered
      media={<BigIcon tone="bad">{expired ? <MailWarning /> : <Link2Off />}</BigIcon>}
      title={title}
      lead={text}
    >
      <div className="grid gap-2.5">
        {exists ? (
          <Link to={paths.signIn} className={buttonClass({ size: 'lg', block: true })}>
            Sign in
          </Link>
        ) : (
          <Link
            to={paths.signUp}
            state={{ email }}
            className={buttonClass({ size: 'lg', block: true })}
          >
            {expired ? 'Send me a new link' : 'Start again'}
          </Link>
        )}
      </div>
    </AuthPanel>
  )
}
