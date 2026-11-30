import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsUUID,
  Max,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
/** Ciphertext envelopes the browser makes: base64/base64url segments joined by '.' or ':' */
const ENVELOPE = /^[A-Za-z0-9+/=_.:-]+$/;

export class KdfParamsDto {
  @ApiProperty({ example: 'argon2id' }) @IsIn(['argon2id']) algorithm!: 'argon2id';
  @ApiProperty({ example: 65536 }) @IsInt() memoryKiB!: number;
  @ApiProperty({ example: 3 }) @IsInt() iterations!: number;
  @ApiProperty({ example: 1 }) @IsInt() parallelism!: number;
}

export class EmailDto {
  @ApiProperty({ example: 'ama.owusu@thebridge.com' }) @IsEmail() @MaxLength(254) email!: string;
}

export class SignupStartDto extends EmailDto {
  @ApiProperty({ example: 'Ama Owusu' }) @IsString() @Length(1, 100) name!: string;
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

export class SignupCompleteDto extends PasswordSetupDto {
  @ApiProperty() @IsString() @Length(20, 200) token!: string;
  @ApiPropertyOptional({ description: 'Vault key encrypted to the company recovery public key (SR-12)' })
  @IsOptional() @IsString() @Matches(ENVELOPE) @MaxLength(4096) wrappedKeyCompany?: string;
}

export class PasswordSignInDto extends EmailDto {
  @ApiProperty() @IsString() @Matches(B64) @Length(44, 44) authProof!: string;
}

export class WebAuthnResponseDto {
  @ApiProperty({ description: 'PublicKeyCredential JSON from @simplewebauthn/browser' }) @IsObject() response!: Record<string, any>;
}

export class PasskeyRegisterOptionsDto {
  @ApiProperty({ example: "Ama's iPhone" }) @IsString() @Length(1, 60) deviceName!: string;
}

export class PasskeyRegisterVerifyDto extends WebAuthnResponseDto {
  @ApiProperty({ example: "Ama's iPhone" }) @IsString() @Length(1, 60) deviceName!: string;
  @ApiProperty({ description: 'Vault key encrypted with the key from this passkey (PRF), for Face ID recovery' })
  @IsString() @Matches(ENVELOPE) @Length(16, 2048) wrappedKeyPasskey!: string;
}

export class RecoveryCompleteDto extends PasswordSetupDto {
  @ApiProperty() @IsString() @Length(20, 200) recoveryToken!: string;
}

export class VaultItemCreateDto {
  @ApiProperty({ description: 'AES-256-GCM ciphertext made in the browser (site, address, username, password, notes)' })
  @IsString() @Matches(ENVELOPE) @Length(16, 100_000) encryptedData!: string;
}

export class VaultItemUpdateDto extends VaultItemCreateDto {
  @ApiProperty({ description: 'The revision the browser last saw; a mismatch returns 409' }) @IsInt() @Min(0) revision!: number;
}

export class VaultListQuery {
  @ApiPropertyOptional({ description: 'Only items changed after this vault revision, including deletions' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) since?: number;
}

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

export class PasskeyRenameDto {
  @ApiProperty({ example: "Ama's MacBook" }) @IsString() @Length(1, 60) deviceName!: string;
}

/** US-20: change the master password. The browser proves the current one and sends the new material. */
export class ChangePasswordDto extends PasswordSetupDto {
  @ApiProperty({ description: 'Proof derived from the CURRENT master password' }) @IsString() @Matches(B64) @Length(44, 44) currentAuthProof!: string;
  @ApiPropertyOptional({ description: 'Vault key encrypted to the company recovery key. Required when GET /account says needsCompanyCopy' })
  @IsOptional() @IsString() @Matches(ENVELOPE) @MaxLength(4096) wrappedKeyCompany?: string;
}

export class PageQuery {
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 50 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

/** US-23: lost device, password still known. */
export class DeviceRecoveryVerifyDto extends TokenDto {
  @ApiProperty() @IsString() @Matches(B64) @Length(44, 44) authProof!: string;
}

/** US-24: full recovery. The browser makes a one-off RSA-OAEP key pair and keeps the private half. */
export class FullRecoveryVerifyDto extends TokenDto {
  @ApiProperty({ description: 'base64 SPKI of a fresh RSA-OAEP (SHA-256, 2048+ bit) public key made in the browser' })
  @IsString() @Matches(B64) @Length(300, 2000) recipientPublicKey!: string;
}

export class RecoveryTokenDto {
  @ApiProperty() @IsString() @Length(20, 200) recoveryToken!: string;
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
