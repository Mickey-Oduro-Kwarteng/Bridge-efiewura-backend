// DTOs: what the auth endpoints accept. Sign-in.
import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';
import { B64, EmailDto } from './shared.dto';

export class PasswordSignInDto extends EmailDto {
  @ApiProperty() @IsString() @Matches(B64) @Length(44, 44) authProof!: string;
}
