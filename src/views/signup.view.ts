// View (the V in MVC): Sign-up.
// Schema classes document the response in Swagger; the builders below make it from models.
import { ApiProperty } from '@nestjs/swagger';
import { EmailToken, KdfParams, User } from '../models';
import { CsrfDto, KdfParamsOut, UserBriefDto, userBrief } from './common.view';

export class SignupVerifyDto {
  @ApiProperty() email!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: KdfParamsOut }) kdfParams!: KdfParamsOut;
}

/** Account made and signed in: the browser already holds the vault key it just created. */
export class SignupCompletedDto extends CsrfDto {
  @ApiProperty({ type: UserBriefDto }) user!: UserBriefDto;
}

// ---------- builders ----------

export const SIGNUP_STARTED = { message: "If this email can be used, we've sent a confirmation link. It expires in 15 minutes." };

export const signupVerifyView = (row: EmailToken, kdfParams: KdfParams) => ({ email: row.email, name: row.name, kdfParams });

export const signupCompletedView = (csrfToken: string, u: User) => ({ csrfToken, user: userBrief(u) });
