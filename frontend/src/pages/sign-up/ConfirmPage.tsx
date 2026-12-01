/**
 * /signup/confirm?token=… (from the email), step 2 of 3: create the master password.
 * The vault key is made here, in the browser; then Face ID is set up on this device.
 */
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { isApiError } from '@/api/errors'
import type { SignupVerify } from '@/api/types'
import { NewPasswordForm } from '@/features/master-password/NewPasswordForm'
import { checkSignupLink, createAccount } from '@/flows/sign-up'
import { AuthPanel } from '@/layouts'
import { useAction } from '@/lib/use-action'
import { paths } from '@/router/paths'
import { LoadingState } from '@/ui'
import { LinkProblem } from './LinkProblem'

type Load =
  | { state: 'loading' }
  | { state: 'ready'; info: SignupVerify }
  | { state: 'failed'; error: unknown }

export default function ConfirmPage() {
  const token = useSearchParams()[0].get('token') ?? ''
  const navigate = useNavigate()
  const [load, setLoad] = useState<Load>({ state: 'loading' })

  useEffect(() => {
    if (!token) return
    let live = true
    checkSignupLink(token).then(
      (info) => live && setLoad({ state: 'ready', info }),
      (error: unknown) => live && setLoad({ state: 'failed', error }),
    )
    return () => {
      live = false
    }
  }, [token])

  const create = useAction(async (password: string) => {
    if (load.state !== 'ready') return
    await createAccount(token, load.info, password)
    navigate(paths.setupDevice, { replace: true })
  })

  if (!token) return <LinkProblem error={null} />
  if (load.state === 'loading') return <LoadingState label="Checking your link…" />
  if (load.state === 'failed') return <LinkProblem error={load.error} />
  // Someone else's account already exists for this email: nothing to create.
  if (isApiError(create.failure, 'ACCOUNT_EXISTS')) return <LinkProblem error={create.failure} />

  const { info } = load
  const first = info.name.split(/\s+/)[0]
  return (
    <AuthPanel
      step={{ current: 2, total: 3, label: 'Master password' }}
      title={`Hi ${first}, create your master password`}
      lead="This one password opens your vault. A phrase of random words is easiest to remember and hardest to guess."
      footer={
        <>
          <span>Not {info.email}?</span>
          <Link to={paths.signUp} className="text-brand font-semibold hover:underline">
            Start again
          </Link>
        </>
      }
    >
      <NewPasswordForm
        who={{ name: info.name, email: info.email }}
        submitLabel={create.busy ? 'Securing your vault…' : 'Continue to Face ID'}
        onSubmit={create.run}
        busy={create.busy}
        error={create.error}
      />
    </AuthPanel>
  )
}
