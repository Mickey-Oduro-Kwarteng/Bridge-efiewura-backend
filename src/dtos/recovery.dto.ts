// DTOs: what the full-recovery endpoints accept (US-24).
import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';
import { B64, TokenDto, PasswordSetupDto } from './shared.dto';

export class RecoveryCompleteDto extends PasswordSetupDto {
  @ApiProperty() @IsString() @Length(20, 200) recoveryToken!: string;
}

/** US-24: full recovery. The browser makes a one-off RSA-OAEP key pair and keeps the private half. */
export class FullRecoveryVerifyDto extends TokenDto {
  @ApiProperty({ description: 'base64 SPKI of a fresh RSA-OAEP (SHA-256, 2048+ bit) public key made in the browser' })
  @IsString() @Matches(B64) @Length(300, 2000) recipientPublicKey!: string;
}
