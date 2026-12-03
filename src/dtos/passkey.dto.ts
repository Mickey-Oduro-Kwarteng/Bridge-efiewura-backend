// DTOs: what the passkey endpoints accept. Face ID devices (US-04, US-18, US-19).
import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';
import { ENVELOPE, WebAuthnResponseDto } from './shared.dto';

export class PasskeyRegisterOptionsDto {
  @ApiProperty({ example: "Ama's iPhone" }) @IsString() @Length(1, 60) deviceName!: string;
}

export class PasskeyRegisterVerifyDto extends WebAuthnResponseDto {
  @ApiProperty({ example: "Ama's iPhone" }) @IsString() @Length(1, 60) deviceName!: string;
  @ApiProperty({ description: 'Vault key encrypted with the key from this passkey (PRF), for Face ID recovery' })
  @IsString() @Matches(ENVELOPE) @Length(16, 2048) wrappedKeyPasskey!: string;
}

export class PasskeyRenameDto {
  @ApiProperty({ example: "Ama's MacBook" }) @IsString() @Length(1, 60) deviceName!: string;
}
