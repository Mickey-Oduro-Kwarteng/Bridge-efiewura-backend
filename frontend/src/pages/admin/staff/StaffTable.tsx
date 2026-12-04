/** Staff as a table on desktop and a plain list on a phone. A row opens that person's page. */
import { Link, useNavigate } from 'react-router'
import type { AdminUser } from '@/api/types'
import { StaffStatusChip } from '@/features/admin/StaffStatusChip'
import { relativeTime } from '@/lib/time'
import { paths } from '@/router/paths'
import { Avatar } from '@/ui'

type Props = { rows: AdminUser[]; pendingIds: Set<string> }

const cell = 'border-line border-b px-3 py-[13px] align-middle'

export function StaffTable({ rows, pendingIds }: Props) {
  const navigate = useNavigate()
  const role = (u: AdminUser) => (u.role === 'admin' ? 'Admin' : 'Staff')
  const last = (u: AdminUser) => (u.lastLoginAt ? relativeTime(u.lastLoginAt as string) : 'Never')
  return (
    <>
      <table className="hidden w-full border-collapse text-sm md:table">
        <thead>
          <tr className="text-muted border-line border-y text-left text-xs font-semibold">
            <th className="py-2.5 pr-3 pl-8 font-semibold">Person</th>
            <th className="px-3 font-semibold">Role</th>
            <th className="px-3 font-semibold">Status</th>
            <th className="px-3 font-semibold">Sessions</th>
            <th className="px-3 pr-6 font-semibold">Last sign-in</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((u) => (
            <tr
              key={u.id}
              className="hover:bg-hover cursor-pointer"
              onClick={() => navigate(paths.adminUser(u.id))}
            >
              <td className={`${cell} pl-8`}>
                <div className="flex items-center gap-2.5">
                  <Avatar name={u.name} className="size-[34px]! text-xs!" />
                  <div className="min-w-0">
                    <Link to={paths.adminUser(u.id)} className="block font-semibold">
                      {u.name}
                    </Link>
                    <small className="text-muted text-[12.5px]">{u.email}</small>
                  </div>
                </div>
              </td>
              <td className={cell}>{role(u)}</td>
              <td className={cell}>
                <StaffStatusChip user={u} recoveryPending={pendingIds.has(u.id)} />
              </td>
              <td className={cell}>{u.activeSessions}</td>
              <td className={`${cell} pr-6`}>
                <small className="text-muted text-[12.5px]">{last(u)}</small>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="px-5 md:hidden">
        {rows.map((u) => (
          <li
            key={u.id}
            className="border-line relative flex items-center gap-3.5 py-[13px] not-first:border-t"
          >
            <Avatar name={u.name} className="size-[38px]! text-xs!" />
            <div className="min-w-0 flex-1">
              <Link
                to={paths.adminUser(u.id)}
                className="block truncate font-semibold after:absolute after:inset-0"
              >
                {u.name}
              </Link>
              <small className="text-muted text-[13px]">
                {role(u)} · {last(u)}
              </small>
            </div>
            <StaffStatusChip user={u} recoveryPending={pendingIds.has(u.id)} />
          </li>
        ))}
      </ul>
    </>
  )
}
