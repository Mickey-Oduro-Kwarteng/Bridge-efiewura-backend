/**
 * Stand-ins for pages not built yet, drawn inside the real layouts so the shell can be reviewed.
 * Each lists what the page will do and which flows it uses. Replaced phase by phase.
 */
import { Construction } from 'lucide-react'
import { AuthPanel, PageBody, PageHeader } from '@/layouts'
import { Notice } from '@/ui'

type Props = { title: string; does: string; flows: string[]; phase: number }

function Uses({ flows }: { flows: string[] }) {
  if (!flows.length) return null
  return (
    <ul className="text-ink-2 mt-3 grid gap-1 text-left font-mono text-[13px]">
      {flows.map((f) => (
        <li key={f}>{f}</li>
      ))}
    </ul>
  )
}

/** Inside the app shell (signed-in pages). */
export function AppPlaceholder({ title, does, flows, phase }: Props) {
  return (
    <>
      <PageHeader title={title} subtitle={does} />
      <PageBody>
        <Notice icon={<Construction />} title={`Built in phase ${phase}`}>
          This page is a placeholder. It will use:
          <Uses flows={flows} />
        </Notice>
      </PageBody>
    </>
  )
}

/** Inside the sign-in layout (public pages). */
export function AuthPlaceholder({ title, does, flows, phase }: Props) {
  return (
    <AuthPanel title={title} lead={does}>
      <Notice icon={<Construction />} title={`Built in phase ${phase}`}>
        This page is a placeholder. It will use:
        <Uses flows={flows} />
      </Notice>
    </AuthPanel>
  )
}
