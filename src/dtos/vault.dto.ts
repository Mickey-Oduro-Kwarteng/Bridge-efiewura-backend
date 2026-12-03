// DTOs: what the vault endpoints accept. Vault items (US-10 to US-14).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Matches, Min } from 'class-validator';
import { ENVELOPE } from './shared.dto';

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
