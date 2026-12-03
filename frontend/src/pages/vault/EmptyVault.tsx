/** A brand-new vault (right after sign-up): one clear action, and three things worth knowing. */
import { Copy, Plus, ScanFace, ShieldCheck, Vault, WandSparkles } from 'lucide-react'
import { Link } from 'react-router'
import { paths } from '@/router/paths'
import { useSession } from '@/session/hooks'
import { BigIcon, buttonClass } from '@/ui'

const tips = (seconds: number) => [
  {
    icon: Copy,
    title: "Copy, don't type",
    text: `Copied passwords clear from the clipboard after ${seconds} seconds.`,
  },
  {
    icon: ShieldCheck,
    title: 'Spot weak ones',
    text: 'We flag passwords that are easy to guess or used twice.',
  },
  {
    icon: ScanFace,
    title: 'Forgot your password?',
    text: 'Face ID on this device can reset it, without losing anything.',
  },
]

export function EmptyVault() {
  const { user, config } = useSession()
  const first = user?.name.split(/\s+/)[0]
  return (
    <>
      <div className="grid justify-items-center px-5 pt-[18px] pb-2 text-center md:px-8 md:pt-[34px] md:pb-[26px]">
        <BigIcon size="lg">
          <Vault />
        </BigIcon>
        <h2 className="font-display mt-4 mb-2 text-2xl font-extrabold tracking-[-0.6px] md:text-[28px]">
          {first ? `Welcome, ${first}. Your vault is ready` : 'Your vault is ready'}
        </h2>
        <p className="text-ink-2 mb-[22px] max-w-[470px] leading-[1.55]">
          Add the logins you use for work. Each one is encrypted on this device before it's saved,
          so only you can read it.
        </p>
        <div className="flex flex-wrap justify-center gap-2.5">
          <Link to={paths.vaultAdd} className={buttonClass({ size: 'lg' })}>
            <Plus />
            Add your first password
          </Link>
          <Link to={paths.generator} className={buttonClass({ size: 'lg', variant: 'secondary' })}>
            <WandSparkles />
            Make a strong password
          </Link>
        </div>
      </div>
      <ul className="border-line mt-2.5 grid border-y md:mx-8 md:mt-2 md:mb-8 md:grid-cols-3 md:rounded-[18px] md:border">
        {tips(config?.clipboardClearSeconds ?? 30).map(({ icon: Icon, title, text }) => (
          <li
            key={title}
            className="border-line flex gap-3 px-5 py-[18px] not-first:border-t md:not-first:border-t-0 md:not-first:border-l"
          >
            <span className="bg-brand-soft text-brand grid size-[38px] flex-none place-items-center rounded-[11px]">
              <Icon aria-hidden="true" className="size-[18px]" />
            </span>
            <div>
              <b className="mb-0.5 block text-sm">{title}</b>
              <small className="text-muted text-[13px] leading-[1.45]">{text}</small>
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
