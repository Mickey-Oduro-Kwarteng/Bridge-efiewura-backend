/**
 * /recover: "Can't get in?" The three ways back the backend supports, as rows. If a full recovery
 * is already waiting in this browser, a strip leads straight back to it.
 */
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  LifeBuoy,
  ScanFace,
  Smartphone,
  type LucideIcon,
} from 'lucide-react'
import { Link } from 'react-router'
import { pendingFullRecovery } from '@/flows/recovery'
import { AuthPanel } from '@/layouts'
import { paths } from '@/router/paths'
import { buttonClass, Spinner } from '@/ui'

const CHOICES: { to: string; icon: LucideIcon; title: string; text: string }[] = [
  {
    to: paths.recoverFaceId,
    icon: ScanFace,
    title: 'I forgot my master password',
    text: 'I still have a device with Face ID set up. Confirm with it, then choose a new password.',
  },
  {
    to: paths.recoverDevice,
    icon: Smartphone,
    title: 'I lost my device',
    text: "I know my master password. We'll email a link to add this device instead.",
  },
  {
    to: paths.recoverFull,
    icon: LifeBuoy,
    title: 'I lost both',
    text: "An admin checks it's really you, then approves. Start it on the device you'll use from now on.",
  },
]

export default function RecoverPage() {
  const [waiting, setWaiting] = useState(false)
  useEffect(() => {
    pendingFullRecovery().then(
      (p) => setWaiting(!!p),
      () => undefined,
    )
  }, [])

  return (
    <AuthPanel
      wide
      title="Let's get you back in"
      lead="Pick what you've lost. Your saved passwords stay safe either way."
      footer={
        <Link to={paths.signIn} className={buttonClass({ variant: 'link' }, 'gap-1.5')}>
          <ArrowLeft />
          Back to sign in
        </Link>
      }
    >
      <ul>
        {CHOICES.map(({ to, icon: Icon, title, text }) => (
          <li key={to} className="border-line not-last:border-b">
            <Link
              to={to}
              className="ease-soft hover:bg-hover hover:rounded-tile grid grid-cols-[48px_1fr_20px] items-center gap-4 py-4 transition-[padding,background-color,border-radius] duration-300 md:px-1.5 md:py-3.5 md:hover:px-3.5"
            >
              <span className="bg-brand-soft text-brand rounded-tile grid size-12 place-items-center">
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <span>
                <b className="mb-[3px] block text-base">{title}</b>
                <span className="text-ink-2 text-[13.5px] leading-[1.45]">{text}</span>
              </span>
              <ChevronRight aria-hidden="true" className="text-muted size-[18px]" />
            </Link>
          </li>
        ))}
      </ul>
      {waiting && (
        <Link
          to={paths.recoverFull}
          className="border-brand mt-3.5 flex items-center gap-3.5 rounded-2xl border bg-white px-4 py-3.5"
        >
          <Spinner />
          <span>
            <b className="text-brand block text-sm">Waiting for an admin</b>
            <span className="text-muted text-[13px]">
              Your request was sent. Open it to check on it; we look every 30 seconds.
            </span>
          </span>
        </Link>
      )}
    </AuthPanel>
  )
}
