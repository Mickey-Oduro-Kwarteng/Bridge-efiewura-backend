import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Auth, RequireAdmin, RequireStepUp } from '../common/auth.guard';
import { Ctx, RequestContext } from '../common/request-context';
import { AdminAuditQuery, SettingsDto } from '../dtos';
import { AdminAuditService } from '../services/admin-audit.service';
import { ResolvedSession } from '../services/sessions.service';
import { AuditListDto, SettingsOutDto } from '../views';

/** Admin only; changing settings needs a fresh emailed-code check (SR-09). */
@ApiTags('Admin')
@Controller('admin')
@RequireAdmin()
export class AdminAuditController {
  constructor(private readonly admin: AdminAuditService) {}

  @Get('audit')
  @ApiOperation({ summary: 'US-29: audit log, filter by person, event and date, newest first' })
  @ApiResponse({ status: 200, type: AuditListDto })
  async list(@Query() q: AdminAuditQuery) {
    const page = q.page ?? 1;
    const pageSize = Math.min(q.pageSize ?? 50, 200);
    const { total, items } = await this.admin.search({ userId: q.userId, event: q.event, from: q.from, to: q.to, page, pageSize });
    return { page, pageSize, total, items };
  }

  @Get('settings')
  @ApiOperation({ summary: 'US-30: current rules (allowed email domains, idle timeout, lockout)' })
  @ApiResponse({ status: 200, type: SettingsOutDto })
  get() {
    return this.admin.currentSettings();
  }

  @Put('settings')
  @RequireStepUp()
  @ApiOperation({ summary: 'US-30: change rules. Needs an emailed-code check in the last 5 minutes; every change is logged' })
  @ApiResponse({ status: 200, type: SettingsOutDto })
  put(@Body() dto: SettingsDto, @Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext) {
    return this.admin.updateSettings(dto, auth.user.id, ctx);
  }
}
