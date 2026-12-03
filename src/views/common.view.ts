// View (the V in MVC): Shapes several endpoints share.
// Schema classes document the response in Swagger; the builders below make it from models.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { User } from '../models';

export class CsrfDto {
  @ApiProperty({ description: 'Send back in the x-csrf-token header on every changing request' }) csrfToken!: string;
}

export class MessageDto {
  @ApiProperty({ example: "If this email can be used, we've sent a link." }) message!: string;
}

export class KdfParamsOut {
  @ApiProperty({ example: 'argon2id' }) algorithm!: string;
  @ApiProperty({ example: 65536 }) memoryKiB!: number;
  @ApiProperty({ example: 3 }) iterations!: number;
  @ApiProperty({ example: 1 }) parallelism!: number;
}

export class UserBriefDto {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ enum: ['staff', 'admin'] }) role?: string;
}

export class VaultUnlockDto {
  @ApiProperty({ description: 'Vault key encrypted with the password-derived key' }) wrappedKeyPw!: string;
  @ApiProperty() salt!: string;
  @ApiProperty({ type: KdfParamsOut }) kdfParams!: KdfParamsOut;
}

/** A code was emailed (sign-in step 2, or step-up). */
export class OtpSentDto {
  @ApiProperty({ example: 'k***@thebridge.com', description: 'Where the code went, partly hidden' }) sentTo!: string;
  @ApiProperty({ example: 10 }) expiresInMinutes!: number;
  @ApiProperty({ example: 30, description: 'Wait this long before asking for another code' }) resendAfterSeconds!: number;
}

export class OkDto {
  @ApiProperty({ example: true }) ok!: boolean;
}

export class EndedDto {
  @ApiProperty({ description: 'How many sessions were ended' }) ended!: number;
}

// ---------- builders ----------

/** Name, email and role: never hashes, salts or keys. */
export const userBrief = (u: User) => ({ id: u.id, email: u.email, name: u.name, role: u.role });

/** What the browser needs to open the vault with the master password. */
export const vaultUnlock = (u: User) => ({ wrappedKeyPw: u.wrappedKeyPw, salt: u.salt, kdfParams: u.kdfParams });
