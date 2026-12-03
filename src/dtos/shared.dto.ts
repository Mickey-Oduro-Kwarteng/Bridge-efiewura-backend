// DTOs: Input shapes used by several endpoints, and the formats they share.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEmail, IsIn, IsInt, IsObject, IsOptional, IsString, Length, Matches, MaxLength, Min, ValidateNested } from 'class-validator';

export const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
/** Ciphertext envelopes the browser makes: base64/base64url segments joined by '.' or ':' */
export const ENVELOPE = /^[A-Za-z0-9+/=_.:-]+$/;

export class KdfParamsDto {
  @ApiProperty({ example: 'argon2id' }) @IsIn(['argon2id']) algorithm!: 'argon2id';
  @ApiProperty({ example: 65536 }) @IsInt() memoryKiB!: number;
  @ApiProperty({ example: 3 }) @IsInt() iterations!: number;
  @ApiProperty({ example: 1 }) @IsInt() parallelism!: number;
}

export class EmailDto {
  @ApiProperty({ example: 'ama.owusu@thebridge.com' }) @IsEmail() @MaxLength(254) email!: string;
}

export class TokenDto {
  @ApiProperty({ description: 'Token from the emailed link' }) @IsString() @Length(20, 200) token!: string;
}

/** What the browser sends whenever it sets a master password. */
export class PasswordSetupDto {
  @ApiProperty({ description: 'base64, 16+ random bytes for Argon2id' }) @IsString() @Matches(B64) @Length(22, 64) salt!: string;
  @ApiProperty({ type: KdfParamsDto }) @IsObject() @ValidateNested() @Type(() => KdfParamsDto) kdfParams!: KdfParamsDto;
  @ApiProperty({ description: 'base64 of the 32-byte proof derived from the master password' }) @IsString() @Matches(B64) @Length(44, 44) authProof!: string;
  @ApiProperty({ description: 'Vault key encrypted with the password-derived key' }) @IsString() @Matches(ENVELOPE) @Length(16, 2048) wrappedKeyPw!: string;
}

/** The 6-digit code from the email (sign-in step 2 and step-up). */
export class OtpCodeDto {
  @ApiProperty({ example: '042917', description: '6 digits, as emailed' }) @IsString() @Matches(/^\d{6}$/, { message: 'code must be 6 digits' }) code!: string;
}

export class PageQuery {
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 50 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

export class RecoveryTokenDto {
  @ApiProperty() @IsString() @Length(20, 200) recoveryToken!: string;
}
