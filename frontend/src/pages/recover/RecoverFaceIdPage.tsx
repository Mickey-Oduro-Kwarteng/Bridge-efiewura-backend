/**
 * /recover/face-id: forgot the master password but still have a device with Face ID.
 * Face ID opens this device's backup of the vault key; then a new master password. Every
 * session ends and they sign in with the new one. All saved passwords stay.
 */
import { useState } from 'react'
import { ArrowLeft, CircleCheck, Fingerprint } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { NewPasswordForm } from '@/features/master-password/NewPasswordForm'
import { verifyWithFaceId, type FaceIdRecovery } from '@/flows/recovery'
import { AuthPanel } from '@/layouts'
import { useAction } from '@/lib/use-action'
import { paths } from '@/router/paths'
import { Button, buttonClass, Notice, ScanBadge } from '@/ui'

export default function RecoverFaceIdPage() {
  const navigate = useNavigate()
  const [verified, setVerified] = useState<FaceIdRecovery | null>(null)
  const check = useAction(async () => setVerified(await verifyWithFaceId()))
  const save = useAction(async (password: string) => {
    await verified!.setNewPassword(password) // signs out everywhere
    navigate(paths.signIn, { replace: true })
  })
  const back = (
    <Link to={paths.recover} className={buttonClass({ variant: 'link' }, 'gap-1.5')}>
      <ArrowLeft />
      Other ways back in
    </Link>
  )

  if (!verified) {
    return (
      <AuthPanel
        centered
        step={{ current: 1, total: 2, label: 'Forgot password' }}
        media={<ScanBadge active={!check.busy} className="mt-3" />}
        title="Confirm with Face ID"
        lead="Use the Face ID, fingerprint or Windows Hello you set up on this device. It opens your vault's backup."
        footer={back}
      >
        {check.error && (
          <Notice tone="bad" className="mb-3.5">
            {check.error}
          </Notice>
        )}
        <Button size="lg" block loading={check.busy} onClick={() => check.run()} autoFocus>
          {!check.busy && <Fingerprint />}
          {check.busy ? 'Waiting for Face ID…' : 'Use Face ID'}
        </Button>
      </AuthPanel>
    )
  }

  return (
    <AuthPanel
      step={{ current: 2, total: 2, label: 'Forgot password' }}
      title="Choose a new master password"
      footer={<span>This step expires in {verified.expiresInMinutes} minutes.</span>}
    >
      <Notice tone="ok" icon={<CircleCheck />} className="mb-4">
        Face ID confirmed for <b>{verified.email}</b>.
      </Notice>
      <NewPasswordForm
        who={{ email: verified.email }}
        submitLabel="Set new password"
        onSubmit={save.run}
        busy={save.busy}
        error={save.error}
      />
      <p className="text-muted mt-3 text-[12.5px]">
        You'll be signed out everywhere. Sign in again with the new password; your saved passwords
        stay.
      </p>
    </AuthPanel>
  )
}
