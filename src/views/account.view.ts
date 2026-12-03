// View (the V in MVC): My account: profile, emailed-code step-up, password, sessions, activity.
// Schema classes document the response in Swagger; the builders below make it from models.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ActivityEvent, AuditLog, Session, User } from '../models';
import { UserBriefDto } from './common.view';

export class AccountDto extends UserBriefDto {
  @ApiProperty({ description: 'A company recovery key exists but this vault has no copy yet: send wrappedKeyCompany on the next password change' }) needsCompanyCopy!: boolean;
  @ApiProperty() createdAt!: Date;
  @ApiPropertyOptional({ nullable: true }) lastLoginAt!: Date | null;
}

export class SessionRowDto {
  @ApiProperty() id!: string;
  @ApiProperty() current!: boolean;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() lastSeenAt!: Date;
  @ApiPropertyOptional({ nullable: true }) ip!: string | null;
  @ApiPropertyOptional({ nullable: true }) userAgent!: string | null;
}

export class ActivityRowDto {
  @ApiProperty({ example: 'signin.completed' }) event!: string;
  @ApiProperty({ example: 'Signed in' }) label!: string;
  @ApiProperty() at!: Date;
  @ApiPropertyOptional({ nullable: true }) ip!: string | null;
  @ApiPropertyOptional({ nullable: true }) device!: string | null;
  @ApiProperty() byAdmin!: boolean;
}

export class ActivityListDto {
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
  @ApiProperty({ type: [ActivityRowDto] }) items!: ActivityRowDto[];
}

export class StepUpDto {
  @ApiProperty({ example: true }) ok!: boolean;
  @ApiProperty({ example: 5 }) validForMinutes!: number;
}

export class PasswordChangedDto {
  @ApiProperty({ example: true }) ok!: boolean;
  @ApiProperty() otherSessionsEnded!: number;
}

export class SessionEndedDto {
  @ApiProperty({ example: true }) ended!: boolean;
  @ApiProperty({ description: 'True when you ended the session you are using' }) current!: boolean;
}

// ---------- builders ----------

/** Plain-language labels for "My activity" (US-16). */
export const ACTIVITY_LABELS: Record<ActivityEvent, string> = {
  'signin.completed': 'Signed in',
  'signin.password_failed': 'Wrong master password',
  'signin.otp_failed': 'Wrong sign-in code',
  'account.locked': 'Sign-in locked after failed attempts',
  'password.changed': 'Master password changed',
  'signout.everywhere': 'Signed out everywhere',
  'session.ended': 'Session ended',
  'recovery.completed': 'Account recovered',
  'recovery.full_requested': 'Full recovery requested',
  'recovery.full_approved': 'Full recovery approved by an admin',
  'recovery.full_rejected': 'Full recovery rejected by an admin',
  'security.not_me': "Reported 'This wasn't me'",
  'admin.user_disabled': 'Account disabled by an admin',
  'admin.user_enabled': 'Account enabled by an admin',
  'admin.user_unlocked': 'Unlocked by an admin',
  'admin.sessions_revoked': 'Signed out everywhere by an admin',
  'admin.role_changed': 'Role changed by an admin',
};

export const accountView = (u: User, needsCompanyCopy: boolean) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  createdAt: u.createdAt,
  lastLoginAt: u.lastLoginAt,
  // GH-16: true when a company recovery key exists but this vault has no copy for it yet.
  needsCompanyCopy,
});

export const STEP_UP_DONE = { ok: true, validForMinutes: 5 };

export const passwordChangedView = (otherSessionsEnded: number) => ({ ok: true, otherSessionsEnded });

export const sessionRowView = (s: Session, currentSessionId: string) => ({
  id: s.id,
  current: s.id === currentSessionId,
  createdAt: s.createdAt,
  lastSeenAt: s.lastSeenAt,
  ip: s.ip,
  userAgent: s.userAgent,
});

export const sessionEndedView = (current: boolean) => ({ ended: true, current });

export const activityRowView = (r: AuditLog) => ({
  event: r.event,
  label: ACTIVITY_LABELS[r.event as ActivityEvent],
  at: r.createdAt,
  ip: r.ip,
  device: typeof r.detail?.device === 'string' ? r.detail.device : null,
  byAdmin: r.actorId !== null && r.actorId !== r.userId,
});

export const activityListView = (page: number, pageSize: number, total: number, rows: AuditLog[]) => ({
  page,
  pageSize,
  total,
  items: rows.map(activityRowView),
});
