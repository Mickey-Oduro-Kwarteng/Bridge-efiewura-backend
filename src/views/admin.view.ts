// View (the V in MVC): Admin. Built field by field: never vault data, wrapped keys, hashes or salts (SR-05).
// Schema classes document the response in Swagger; the builders below make it from models.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { User } from '../models';

export class AdminUserDto {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ['staff', 'admin'] }) role!: string;
  @ApiProperty({ enum: ['active', 'disabled', 'locked'] }) status!: string;
  @ApiProperty() active!: boolean;
  @ApiPropertyOptional({ nullable: true }) lockedUntil!: Date | null;
  @ApiProperty() failedAttempts!: number;
  @ApiProperty() createdAt!: Date;
  @ApiPropertyOptional({ nullable: true }) lastLoginAt!: Date | null;
  @ApiProperty() activeSessions!: number;
}

export class AdminUserListDto {
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
  @ApiProperty({ type: [AdminUserDto] }) items!: AdminUserDto[];
}

export class AuditRowDto {
  @ApiProperty() id!: string;
  @ApiProperty() event!: string;
  @ApiProperty() createdAt!: Date;
  @ApiPropertyOptional({ nullable: true }) ip!: string | null;
  @ApiPropertyOptional({ nullable: true, type: Object }) detail!: Record<string, unknown> | null;
  @ApiPropertyOptional({ nullable: true }) userId!: string | null;
  @ApiPropertyOptional({ nullable: true }) userEmail!: string | null;
  @ApiPropertyOptional({ nullable: true }) actorId!: string | null;
  @ApiPropertyOptional({ nullable: true }) actorEmail!: string | null;
}

export class AuditListDto {
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
  @ApiProperty({ type: [AuditRowDto] }) items!: AuditRowDto[];
}

export class SettingsOutDto {
  @ApiProperty({ example: ['thebridge.com'] }) allowedEmailDomains!: string[];
  @ApiProperty({ example: 10 }) idleTimeoutMinutes!: number;
  @ApiProperty({ example: 5 }) lockoutMaxAttempts!: number;
  @ApiProperty({ example: 15 }) lockoutMinutes!: number;
}

export class AdminRecoveryDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'pending_approval' }) status!: string;
  @ApiPropertyOptional({ nullable: true }) ip!: string | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() expiresAt!: Date;
  @ApiPropertyOptional({ nullable: true }) decidedAt!: Date | null;
  @ApiPropertyOptional({ nullable: true }) reason!: string | null;
  @ApiProperty() userId!: string;
  @ApiProperty() email!: string;
  @ApiProperty() name!: string;
}

export class DecisionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['approved', 'rejected'] }) status!: string;
}

// ---------- builders ----------

/** The admin view of a staff member. */
export function adminUserView(u: User, activeSessions: number) {
  const locked = !!u.lockedUntil && u.lockedUntil.getTime() > Date.now();
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    status: !u.active ? 'disabled' : locked ? 'locked' : 'active',
    active: u.active,
    lockedUntil: locked ? u.lockedUntil : null,
    failedAttempts: u.failedAttempts,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    activeSessions,
  };
}

export const decisionView = (id: string, status: 'approved' | 'rejected') => ({ id, status });
