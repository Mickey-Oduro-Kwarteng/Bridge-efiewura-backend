import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrors } from '../common/api-docs';
import { Auth, RequireSession, RequireStepUp } from '../common/auth.guard';
import { Ctx, RequestContext } from '../common/request-context';
import { ChangePasswordDto, OtpCodeDto, PageQuery } from '../dtos';
import { AccountService } from '../services/account.service';
import { ResolvedSession } from '../services/sessions.service';
import {
  AccountDto,
  accountView,
  ActivityListDto,
  activityListView,
  PasswordChangedDto,
  passwordChangedView,
  SessionEndedDto,
  sessionEndedView,
  SessionRowDto,
  sessionRowView,
  OtpSentDto,
  STEP_UP_DONE,
  StepUpDto,
} from '../views';

@ApiTags('Account')
@Controller('account')
@RequireSession('full')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get()
  @ApiOperation({ summary: 'My profile' })
  @ApiResponse({ status: 200, type: AccountDto })
  me(@Auth() { user }: ResolvedSession) {
    return accountView(user, this.account.needsCompanyCopy(user));
  }

  // ---------- SR-09: emailed-code step-up ----------

  @Post('step-up/send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'SR-09: email a code before a sensitive action (password change, admin changes)' })
  @ApiResponse({ status: 200, type: OtpSentDto })
  @ApiErrors('OTP_COOLDOWN', 'OTP_LIMIT')
  stepUpSend(@Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext) {
    return this.account.sendStepUpCode(auth, ctx);
  }

  @Post('step-up/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'SR-09: check the emailed code; sensitive actions are allowed for 5 minutes' })
  @ApiErrors('OTP_INVALID', 'OTP_EXPIRED', 'ACCOUNT_LOCKED', 'TOO_MANY_ATTEMPTS')
  @ApiResponse({ status: 200, type: StepUpDto })
  async stepUpVerify(@Body() dto: OtpCodeDto, @Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext) {
    await this.account.stepUp(auth, dto.code, ctx);
    return STEP_UP_DONE;
  }

  // ---------- US-20 / US-21: password and sessions ----------

  @Post('password')
  @HttpCode(HttpStatus.OK)
  @RequireStepUp()
  @ApiOperation({ summary: 'US-20: change the master password. Needs the current password proof and an emailed-code check in the last 5 minutes; other sessions end' })
  @ApiErrors('INVALID_CREDENTIALS', 'ACCOUNT_LOCKED', 'TOO_MANY_ATTEMPTS', 'BUSY', 'KDF_PARAMS', 'STEP_UP_REQUIRED', 'COMPANY_COPY_REQUIRED')
  @ApiResponse({ status: 200, type: PasswordChangedDto })
  async changePassword(@Body() dto: ChangePasswordDto, @Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext) {
    return passwordChangedView(await this.account.changePassword(auth, dto, ctx));
  }

  @Get('sessions')
  @ApiOperation({ summary: 'US-21: where I am signed in' })
  @ApiResponse({ status: 200, type: [SessionRowDto] })
  async sessionsList(@Auth() auth: ResolvedSession) {
    return (await this.account.listSessions(auth.user.id)).map((s) => sessionRowView(s, auth.session.id));
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-21: end one session' })
  @ApiErrors('NOT_FOUND')
  @ApiResponse({ status: 200, type: SessionEndedDto })
  async endSession(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext) {
    await this.account.endSession(auth, id, ctx);
    return sessionEndedView(id === auth.session.id);
  }

  // ---------- US-16: my activity ----------

  @Get('activity')
  @ApiOperation({ summary: 'US-16: my sign-ins, failures, device and password changes, newest first' })
  @ApiResponse({ status: 200, type: ActivityListDto })
  async activity(@Query() q: PageQuery, @Auth() auth: ResolvedSession) {
    const page = q.page ?? 1;
    const pageSize = Math.min(q.pageSize ?? 50, 100);
    const { rows, total } = await this.account.activity(auth.user.id, page, pageSize);
    return activityListView(page, pageSize, total, rows);
  }
}
