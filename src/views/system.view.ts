// View (the V in MVC): Health, public settings and the dev inbox.
// Schema classes document the response in Swagger; the builders below make it from models.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AppConfig } from '../config/app-config';
import { EffectiveSettings } from '../services/settings.service';
import { KdfParamsOut } from './common.view';

export class LiveDto {
  @ApiProperty({ example: 'ok' }) status!: string;
  @ApiProperty({ example: '1.0.0' }) version!: string;
  @ApiProperty() startedAt!: string;
}

export class PublicConfigDto {
  @ApiProperty({ example: ['thebridge.com'] }) allowedEmailDomains!: string[];
  @ApiProperty({ type: KdfParamsOut }) kdfDefaults!: KdfParamsOut;
  @ApiPropertyOptional({ nullable: true, description: 'Company recovery public key (PEM, RSA-OAEP SHA-256); null when not set up' }) recoveryPublicKey!: string | null;
  @ApiProperty({ example: 10 }) idleTimeoutMinutes!: number;
  @ApiProperty({ example: 30 }) clipboardClearSeconds!: number;
  @ApiProperty({ example: 12 }) minPasswordLength!: number;
  @ApiProperty({ example: 5000 }) vaultMaxItems!: number;
}

export class DevMailDto {
  @ApiProperty() to!: string;
  @ApiProperty() subject!: string;
  @ApiProperty() text!: string;
}

// ---------- builders ----------

export const liveView = (version: string, startedAt: string) => ({ status: 'ok', version, startedAt });

export const publicConfigView = (settings: EffectiveSettings, config: AppConfig) => ({
  allowedEmailDomains: settings.allowedEmailDomains,
  kdfDefaults: config.kdfDefaults,
  recoveryPublicKey: config.recoveryPublicKeyPem,
  idleTimeoutMinutes: settings.idleTimeoutMinutes,
  clipboardClearSeconds: 30,
  minPasswordLength: 12,
  vaultMaxItems: config.vaultQuota.maxItems,
});
