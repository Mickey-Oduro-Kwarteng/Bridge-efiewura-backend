/**
 * /signin. Three faces:
 *  - Welcome back (vault locked, or idle/remote sign-out): only the master password;
 *  - the full form: email and master password;
 *  - then Face ID. Once the vault opens, the route guard takes them where they were going.
 */
import { useState } from 'react'
import type { PasswordStep } from '@/flows/sign-in'
import { useSession } from '@/session/hooks'
import { forgetLastUser, signOut } from '@/session/session'
import { FaceIdStep } from './FaceIdStep'
import { PasswordForm } from './PasswordForm'
import { WelcomeBackForm } from './WelcomeBackForm'

export default function SignInPage() {
  const { status, user, lastUser, signedOutReason } = useSession()
  const [step, setStep] = useState<PasswordStep | null>(null)

  if (step) {
    return (
      <FaceIdStep
        step={step}
        onRestart={() => {
          void step.cancel()
          setStep(null)
        }}
      />
    )
  }

  const known = status === 'locked' ? user : lastUser
  if (known) {
    return (
      <WelcomeBackForm
        user={known}
        reason={status === 'locked' ? 'locked' : signedOutReason}
        onPassword={setStep}
        onNotYou={() => (status === 'locked' ? void signOut('signed-out') : forgetLastUser())}
      />
    )
  }
  return <PasswordForm reason={signedOutReason} onPassword={setStep} />
}
