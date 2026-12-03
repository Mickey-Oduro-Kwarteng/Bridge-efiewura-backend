// View (the V in MVC): Sign-in and sessions.
// Schema classes document the response in Swagger; the builders below make it from models.
import { ApiProperty } from '@nestjs/swagger';
import { KdfParams, User } from '../models';
import { OtpSent } from '../services/otp.service';
import { ResolvedSession } from '../services/sessions.service';
import { CsrfDto, KdfParamsOut, UserBriefDto, VaultUnlockDto, userBrief, vaultUnlock } from './common.view';

export class PreloginDto {
  @ApiProperty({ description: 'base64 salt for Argon2id (fake but stable for unknown emails)' }) salt!: string;
  @ApiProperty({ type: KdfParamsOut }) kdfParams!: KdfParamsOut;
}

/** Step 1 passed: a code was emailed. */
export class PasswordOkDto extends CsrfDto {
  @ApiProperty({ example: 'code', description: "Next step: send the emailed code to POST /auth/code" }) next!: string;
  @ApiProperty({ example: 'k***@thebridge.com', description: 'Where the code went, partly hidden' }) sentTo!: string;
  @ApiProperty({ example: 10 }) expiresInMinutes!: number;
  @ApiProperty({ example: 30, description: 'Wait this long before POST /auth/code/resend' }) resendAfterSeconds!: number;
}

export class SignInDto extends CsrfDto {
  @ApiProperty({ type: UserBriefDto }) user!: UserBriefDto;
  @ApiProperty({ type: VaultUnlockDto }) vault!: VaultUnlockDto;
}

export class SessionInfoDto extends CsrfDto {
  @ApiProperty({ enum: ['partial', 'full'], description: 'partial: waiting for the emailed code' }) stage!: string;
  @ApiProperty() expiresAt!: Date;
  @ApiProperty({ type: UserBriefDto }) user!: UserBriefDto;
}

// ---------- builders ----------

export const preloginView = (salt: string, kdfParams: KdfParams) => ({ salt, kdfParams });

export const passwordOkView = (csrfToken: string, sent: OtpSent) => ({ next: 'code', csrfToken, ...sent });

export const signInView = (csrfToken: string, user: User) => ({ csrfToken, user: userBrief(user), vault: vaultUnlock(user) });

export const sessionInfoView = ({ session, user }: ResolvedSession) => ({
  stage: session.stage,
  csrfToken: session.csrfToken,
  expiresAt: session.expiresAt,
  user: userBrief(user),
});
