/** Admin: approving or rejecting full recoveries. */
import { audit, nowIso, sendMail } from '../db'
import { route } from '../kit'
import { IT_EMAIL } from '../services'
import { A, AS, pendingRecovery, rewrap } from './admin-shared'

export const adminRecoveryHandlers = [
  // ---------- full-recovery approvals ----------
  route(
    'get',
    '/admin/recoveries',
    ({ db, query }) => {
      const status = query.get('status') ?? 'pending_approval'
      return db.recoveries
        .filter((r) => r.type === 'full' && r.status === status)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 200)
        .map((r) => {
          const u = db.users.find((x) => x.id === r.userId)!
          return {
            id: r.id,
            status: r.status,
            ip: r.ip,
            createdAt: r.createdAt,
            expiresAt: r.expiresAt,
            decidedAt: r.decidedAt,
            reason: r.decisionReason,
            userId: u.id,
            email: u.email,
            name: u.name,
          }
        })
    },
    A,
  ),

  route(
    'post',
    '/admin/recoveries/:id/approve',
    async (ctx) => {
      const { request, user } = pendingRecovery(ctx)
      request.rewrappedKey = await rewrap(
        ctx.db,
        user.wrappedKeyCompany!,
        request.recipientPublicKey!,
      )
      Object.assign(request, { status: 'approved', decidedBy: ctx.user.id, decidedAt: nowIso() })
      audit(ctx.db, 'recovery.full_approved', {
        userId: user.id,
        actorId: ctx.user.id,
        detail: { requestId: request.id },
      })
      sendMail(ctx.db, {
        kind: 'security_alert',
        to: user.email,
        subject: 'Your Bridge Gatehouse recovery was approved',
        text: `Hi ${user.name},\n\nAn admin approved your vault recovery. Go back to the same browser where you started it to set a new master password. The request expires on ${new Date(request.expiresAt!).toUTCString()}.`,
      })
      return { id: request.id, status: 'approved' }
    },
    AS,
  ),

  route(
    'post',
    '/admin/recoveries/:id/reject',
    (ctx) => {
      const { request, user } = pendingRecovery(ctx)
      const reason = typeof ctx.body.reason === 'string' ? ctx.body.reason.slice(0, 300) : null
      Object.assign(request, {
        status: 'rejected',
        // The token is kept so the person's browser can see "rejected" and the reason.
        decidedBy: ctx.user.id,
        decidedAt: nowIso(),
        decisionReason: reason,
      })
      audit(ctx.db, 'recovery.full_rejected', {
        userId: user.id,
        actorId: ctx.user.id,
        detail: { requestId: request.id, reason },
      })
      sendMail(ctx.db, {
        kind: 'security_alert',
        to: user.email,
        subject: 'Your Bridge Gatehouse recovery was not approved',
        text: `Hi ${user.name},\n\nAn admin did not approve your vault recovery.${reason ? `\nReason: ${reason}` : ''}\nContact IT (${IT_EMAIL}) if you need help.`,
      })
      return { id: request.id, status: 'rejected' }
    },
    AS,
  ),
]
