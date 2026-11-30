/** Mirrors the backend's SecurityController: the "This wasn't me" link (US-25). */
import { audit, isPast, sendMail } from '../db'
import { endAllSessions, MockError, route, str } from '../kit'
import { IT_EMAIL } from '../services'

export const securityHandlers = [
  route('post', '/security/not-me', ({ db, body }) => {
    const token = str(body, 'token', { min: 20, max: 200 })
    const row = db.emailTokens.find((t) => t.token === token && t.purpose === 'not_me')
    if (!row || !row.userId || isPast(row.expiresAt)) {
      throw new MockError(
        400,
        'LINK_INVALID',
        'This link is not valid or has expired. Contact IT directly.',
      )
    }
    if (row.used) return { ok: true, ended: 0 }
    row.used = true
    const user = db.users.find((u) => u.id === row.userId)!
    const ended = endAllSessions(db, user.id)
    audit(db, 'security.not_me', { userId: user.id, detail: { sessionsEnded: ended } })
    sendMail(db, {
      kind: 'it_alert',
      to: IT_EMAIL,
      subject: 'Gatehouse: staff member reported activity that was not them',
      text: `${user.email} used "This wasn't me" on ${new Date().toUTCString()} from IP 127.0.0.1.\nAll their sessions were ended (${ended}). Please contact them and review the audit log.`,
    })
    return { ok: true, ended, next: 'Change your master password and contact IT.' }
  }),
]
