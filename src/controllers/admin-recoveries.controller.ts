import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrors } from '../common/api-docs';
import { Auth, RequireAdmin, RequireStepUp } from '../common/auth.guard';
import { Ctx, RequestContext } from '../common/request-context';
import { AdminRecoveryDecisionDto } from '../dtos';
import { AdminRecoveriesService } from '../services/admin-recoveries.service';
import { ResolvedSession } from '../services/sessions.service';
import { AdminRecoveryDto, DecisionDto, decisionView } from '../views';

@ApiTags('Admin')
@Controller('admin/recoveries')
@RequireAdmin()
export class AdminRecoveriesController {
  constructor(private readonly recoveries: AdminRecoveriesService) {}

  @Get()
  @ApiQuery({ name: 'status', required: false, enum: ['pending_approval', 'approved', 'rejected', 'completed', 'expired'] })
  @ApiOperation({ summary: 'Full-recovery requests (default: waiting for approval)' })
  @ApiResponse({ status: 200, type: [AdminRecoveryDto] })
  list(@Query('status') status = 'pending_approval') {
    return this.recoveries.list(status);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequireStepUp()
  @ApiOperation({ summary: 'Approve a full recovery. Needs an emailed-code check in the last 5 minutes; not for your own account' })
  @ApiErrors('SELF_APPROVAL', 'ALREADY_DECIDED', 'RECOVERY_EXPIRED', 'NO_COMPANY_KEY', 'NOT_FOUND', 'RECOVERY_SERVICE_UNAVAILABLE')
  @ApiResponse({ status: 200, type: DecisionDto })
  async approve(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext) {
    await this.recoveries.approve(id, auth.user.id, ctx);
    return decisionView(id, 'approved');
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequireStepUp()
  @ApiOperation({ summary: 'Reject a full recovery. Needs an emailed-code check in the last 5 minutes' })
  @ApiErrors('SELF_APPROVAL', 'ALREADY_DECIDED', 'RECOVERY_EXPIRED', 'NOT_FOUND')
  @ApiResponse({ status: 200, type: DecisionDto })
  async reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminRecoveryDecisionDto, @Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext) {
    await this.recoveries.reject(id, auth.user.id, dto.reason, ctx);
    return decisionView(id, 'rejected');
  }
}
