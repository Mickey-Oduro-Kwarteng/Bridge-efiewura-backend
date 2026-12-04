/**
 * /admin/settings: rules for everyone, used straight away and logged. Saving asks for an emailed code.
 * "Last changed by" comes from the audit log (the settings themselves don't record it).
 */
import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import type { AuditRow, Settings } from '@/api/types'
import { act } from '@/features/admin/act'
import { auditLog, getSettings, saveSettings } from '@/flows/admin'
import { PageBody, PageHeader } from '@/layouts'
import { SettingsRow } from '@/layouts/app/SettingsRow'
import { clockTime, relativeTime } from '@/lib/time'
import { sessionStore } from '@/session/session'
import { Button, ErrorState, LoadingState } from '@/ui'
import { DomainsEditor } from './DomainsEditor'
import { NumberBox } from './NumberBox'

type Draft = {
  allowedEmailDomains: string[]
  idleTimeoutMinutes: number | ''
  lockoutMaxAttempts: number | ''
  lockoutMinutes: number | ''
}
const LIMITS = {
  idleTimeoutMinutes: [1, 60],
  lockoutMaxAttempts: [3, 10],
  lockoutMinutes: [5, 60],
} as const

export default function SettingsPage() {
  const [saved, setSaved] = useState<Settings | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [last, setLast] = useState<AuditRow | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getSettings().then(
      (s) => (setSaved(s), setDraft(s)),
      () => setFailed(true),
    )
    auditLog({ event: 'admin.settings_changed', pageSize: 1 }).then(
      (r) => setLast(r.items[0] ?? null),
      () => undefined,
    )
  }, [])

  if (failed)
    return (
      <>
        <PageHeader title="Settings" />
        <ErrorState title="Couldn't load the settings" />
      </>
    )
  if (!saved || !draft)
    return (
      <>
        <PageHeader title="Settings" />
        <LoadingState />
      </>
    )

  const inRange = (k: keyof typeof LIMITS) => {
    const v = draft[k]
    return v !== '' && v >= LIMITS[k][0] && v <= LIMITS[k][1]
  }
  const valid =
    draft.allowedEmailDomains.length > 0 &&
    inRange('idleTimeoutMinutes') &&
    inRange('lockoutMaxAttempts') &&
    inRange('lockoutMinutes')
  const patch: Partial<Settings> = {}
  if (draft.allowedEmailDomains.join() !== saved.allowedEmailDomains.join())
    patch.allowedEmailDomains = draft.allowedEmailDomains
  for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[])
    if (draft[k] !== saved[k]) patch[k] = draft[k] as number
  const dirty = Object.keys(patch).length > 0
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft({ ...draft, [k]: v })

  async function save() {
    setBusy(true)
    const next = await act(() => saveSettings(patch), 'Settings saved. They apply straight away.')
    setBusy(false)
    if (!next) return
    setSaved(next)
    setDraft(next)
    const config = sessionStore.get().config
    if (config)
      sessionStore.set({
        config: {
          ...config,
          idleTimeoutMinutes: next.idleTimeoutMinutes,
          allowedEmailDomains: next.allowedEmailDomains,
        },
      })
    auditLog({ event: 'admin.settings_changed', pageSize: 1 }).then(
      (r) => setLast(r.items[0] ?? null),
      () => undefined,
    )
  }

  const sentence = 'text-ink-2 flex flex-wrap items-center gap-2.5 text-[14.5px]'
  return (
    <>
      <PageHeader
        title="Settings"
        subtitle="Rules for everyone. Changes apply straight away and are logged."
      />
      <PageBody>
        <SettingsRow
          title="Who can sign up"
          description="Only email addresses on these domains can create a vault."
        >
          <DomainsEditor
            value={draft.allowedEmailDomains}
            onChange={(d) => set('allowedEmailDomains', d)}
          />
        </SettingsRow>
        <SettingsRow
          title="Auto sign-out"
          description="Sign people out after this long without activity. 1 to 60 minutes."
        >
          <div className={sentence}>
            After{' '}
            <NumberBox
              label="Minutes"
              value={draft.idleTimeoutMinutes}
              min={1}
              max={60}
              onChange={(v) => set('idleTimeoutMinutes', v)}
            />{' '}
            minutes without activity
          </div>
        </SettingsRow>
        <SettingsRow
          title="Sign-in lockout"
          description="Stops password guessing. 3 to 10 tries, for 5 to 60 minutes. Admins can unlock someone early."
        >
          <div className={sentence}>
            Lock after{' '}
            <NumberBox
              label="Wrong tries"
              value={draft.lockoutMaxAttempts}
              min={3}
              max={10}
              onChange={(v) => set('lockoutMaxAttempts', v)}
            />{' '}
            wrong tries, for{' '}
            <NumberBox
              label="Minutes locked"
              value={draft.lockoutMinutes}
              min={5}
              max={60}
              onChange={(v) => set('lockoutMinutes', v)}
            />{' '}
            minutes
          </div>
        </SettingsRow>
        <div className="border-line flex flex-wrap items-center justify-end gap-3 border-t pt-[18px] pb-1">
          {last && (
            <span className="text-muted mr-auto text-[12.5px]">
              Last changed {relativeTime(last.createdAt)} at {clockTime(last.createdAt)}
              {last.actorEmail ? ` by ${last.actorEmail as string}` : ''}
            </span>
          )}
          {dirty && (
            <Button variant="ghost" onClick={() => setDraft(saved)} disabled={busy}>
              Undo changes
            </Button>
          )}
          <Button onClick={save} loading={busy} disabled={!dirty || !valid}>
            {!busy && <Check />}
            Save changes
          </Button>
        </div>
      </PageBody>
    </>
  )
}
