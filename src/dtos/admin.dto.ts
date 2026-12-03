// DTOs: what the admin endpoints accept. Admin (US-26 to US-30).
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsUUID, Max, IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { PageQuery } from './shared.dto';

export class AdminUsersQuery {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) q?: string;
  @ApiPropertyOptional({ enum: ['active', 'disabled', 'locked'] }) @IsOptional() @IsIn(['active', 'disabled', 'locked']) status?: 'active' | 'disabled' | 'locked';
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 25 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

export class AdminUserPatchDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
  @ApiPropertyOptional({ enum: ['staff', 'admin'] }) @IsOptional() @IsIn(['staff', 'admin']) role?: 'staff' | 'admin';
}

export class AdminRecoveryDecisionDto {
  @ApiPropertyOptional({ description: 'Why (shown to the staff member on rejection)' }) @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class AdminAuditQuery extends PageQuery {
  @ApiPropertyOptional() @IsOptional() @IsUUID() userId?: string;
  @ApiPropertyOptional({ example: 'signin.password_failed' }) @IsOptional() @IsString() @MaxLength(60) event?: string;
  @ApiPropertyOptional({ example: '2026-11-01' }) @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional({ example: '2026-11-30' }) @IsOptional() @IsDateString() to?: string;
}

export class SettingsDto {
  @ApiPropertyOptional({ example: ['thebridge.com'] }) @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsString({ each: true }) @Matches(/^[a-z0-9.-]+\.[a-z]{2,}$/, { each: true }) allowedEmailDomains?: string[];
  @ApiPropertyOptional({ example: 10 }) @IsOptional() @IsInt() @Min(1) @Max(60) idleTimeoutMinutes?: number;
  @ApiPropertyOptional({ example: 5 }) @IsOptional() @IsInt() @Min(3) @Max(10) lockoutMaxAttempts?: number;
  @ApiPropertyOptional({ example: 15 }) @IsOptional() @IsInt() @Min(5) @Max(60) lockoutMinutes?: number;
}
