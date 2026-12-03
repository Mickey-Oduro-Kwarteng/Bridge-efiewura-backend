// DTOs: what the signup endpoints accept. Sign-up (US-01 to US-03).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { ENVELOPE, EmailDto, PasswordSetupDto } from './shared.dto';

export class SignupStartDto extends EmailDto {
  @ApiProperty({ example: 'Ama Owusu' }) @IsString() @Length(1, 100) name!: string;
}

export class SignupCompleteDto extends PasswordSetupDto {
  @ApiProperty() @IsString() @Length(20, 200) token!: string;
  @ApiPropertyOptional({ description: 'Vault key encrypted to the company recovery public key (SR-12)' })
  @IsOptional() @IsString() @Matches(ENVELOPE) @MaxLength(4096) wrappedKeyCompany?: string;
}
