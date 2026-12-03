// DTOs: what the account endpoints accept. My account (US-20).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { B64, ENVELOPE, PasswordSetupDto } from './shared.dto';

/** US-20: change the master password. The browser proves the current one and sends the new material. */
export class ChangePasswordDto extends PasswordSetupDto {
  @ApiProperty({ description: 'Proof derived from the CURRENT master password' }) @IsString() @Matches(B64) @Length(44, 44) currentAuthProof!: string;
  @ApiPropertyOptional({ description: 'Vault key encrypted to the company recovery key. Required when GET /account says needsCompanyCopy' })
  @IsOptional() @IsString() @Matches(ENVELOPE) @MaxLength(4096) wrappedKeyCompany?: string;
}
