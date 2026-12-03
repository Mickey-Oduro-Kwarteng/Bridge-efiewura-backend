// View (the V in MVC): 'This wasn't me'.
// Schema classes document the response in Swagger; the builders below make it from models.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class NotMeDto {
  @ApiProperty({ example: true }) ok!: boolean;
  @ApiProperty() ended!: number;
  @ApiPropertyOptional({ example: 'Change your master password and contact IT.' }) next?: string;
}

// ---------- builders ----------

/** `ended` is null when the link was already used: same outcome, nothing more to do. */
export const notMeView = (ended: number | null) =>
  ended === null ? { ok: true, ended: 0 } : { ok: true, ended, next: 'Change your master password and contact IT.' };
