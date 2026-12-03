// View (the V in MVC): Face ID devices.
// Schema classes document the response in Swagger; the builders below make it from models.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Passkey } from '../models';
import { CsrfDto } from './common.view';

export class PasskeyDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: "Ama's iPhone" }) deviceName!: string;
  @ApiProperty() createdAt!: Date;
  @ApiPropertyOptional({ nullable: true }) lastUsedAt!: Date | null;
}

export class PasskeyRegisteredDto extends CsrfDto {
  @ApiProperty({ type: PasskeyDto }) passkey!: PasskeyDto;
}

export class RemovedDeviceDto {
  @ApiProperty({ type: PasskeyDto }) removed!: PasskeyDto;
}

// ---------- builders ----------

export const passkeyView = (p: Passkey) => ({ id: p.id, deviceName: p.deviceName, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt });

export const passkeyRegisteredView = (csrfToken: string, p: Passkey) => ({ csrfToken, passkey: passkeyView(p) });

export const removedDeviceView = (p: Passkey) => ({ removed: passkeyView(p) });
