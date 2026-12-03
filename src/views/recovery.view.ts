// View (the V in MVC): Full recovery (forgotten master password), approved by an admin.
// Schema classes document the response in Swagger; the builders below make it from models.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { KdfParams, RecoveryRequest } from '../models';
import { KdfParamsOut } from './common.view';

export class FullRecoveryRequestDto {
  @ApiProperty() requestId!: string;
  @ApiProperty({ description: 'Keep in this browser; used for /status and /complete' }) recoveryToken!: string;
  @ApiProperty({ example: 'pending_approval' }) status!: string;
  @ApiProperty() expiresAt!: Date;
}

export class FullRecoveryStatusDto {
  @ApiProperty({ enum: ['pending_approval', 'approved', 'rejected', 'completed', 'expired'] }) status!: string;
  @ApiPropertyOptional({ nullable: true }) reason!: string | null;
  @ApiPropertyOptional({ nullable: true, description: 'When approved: the vault key encrypted to your one-off key (RSA-OAEP SHA-256, base64)' }) rewrappedKey!: string | null;
  @ApiProperty({ type: KdfParamsOut }) kdfParams!: KdfParamsOut;
  @ApiProperty() expiresAt!: Date;
}

export class RecoveryCompletedDto {
  @ApiProperty({ example: true }) ok!: boolean;
  @ApiProperty({ example: 'sign_in' }) next!: string;
}

// ---------- builders ----------

export const FULL_RECOVERY_STARTED = { message: "If this email has an account that can be recovered, we've sent a link. It expires in 15 minutes." };
export const RECOVERY_COMPLETED = { ok: true, next: 'sign_in' };

export const fullRecoveryRequestView = (requestId: string, recoveryToken: string, expiresAt: Date) => ({
  requestId,
  recoveryToken,
  status: 'pending_approval',
  expiresAt,
});

/** The re-encrypted key is only ever shown once approved; the rejection reason only once rejected. */
export const fullRecoveryStatusView = (r: RecoveryRequest, kdfParams: KdfParams) => ({
  status: r.status,
  reason: r.status === 'rejected' ? r.decisionReason : null,
  rewrappedKey: r.status === 'approved' ? r.rewrappedKey : null,
  kdfParams,
  expiresAt: r.expiresAt,
});
