import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrors } from '../common/api-docs';
import { Auth, RequireAdmin, RequireStepUp } from '../common/auth.guard';
import { Ctx, RequestContext } from '../common/request-context';
import { AdminUserPatchDto, AdminUsersQuery } from '../dtos';
import { AdminUsersService } from '../services/admin-users.service';
import { ResolvedSession } from '../services/sessions.service';
import { AdminUserDto, AdminUserListDto, adminUserView, EndedDto } from '../views';

@ApiTags('Admin')
@Controller('admin/users')
@RequireAdmin()
export class AdminController {
  constructor(private readonly admin: AdminUsersService) {}

  @Get()
  @ApiOperation({ summary: 'List staff; search by name or email, filter by status' })
  @ApiResponse({ status: 200, type: AdminUserListDto })
  async list(@Query() query: AdminUsersQuery) {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 25, 100);
    const { rows, total, sessions } = await this.admin.search({ q: query.q, status: query.status, page, pageSize });
    return {
      page,
      pageSize,
      total,
      items: rows.map((u) => adminUserView(u, sessions.get(u.id) ?? 0)),
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Staff details: sessions, lockout' })
  @ApiResponse({ status: 200, type: AdminUserDto })
  @ApiErrors('NOT_FOUND')
  details(@Param('id', ParseUUIDPipe) id: string) {
    return this.detailsView(id);
  }

  @Patch(':id')
  @RequireStepUp()
  @ApiOperation({ summary: 'Disable, enable or change role (US-27). Disabling signs them out everywhere at once (SR-15)' })
  @ApiResponse({ status: 200, type: AdminUserDto })
  @ApiErrors('NOT_FOUND', 'SELF_CHANGE', 'NOTHING_TO_CHANGE')
  async patch(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminUserPatchDto, @Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext) {
    await this.admin.update(id, dto, auth.user.id, ctx);
    return this.detailsView(id);
  }

  @Post(':id/unlock')
  @RequireStepUp()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Clear a lockout (US-28)' })
  @ApiResponse({ status: 200, type: AdminUserDto })
  @ApiErrors('NOT_FOUND')
  async unlock(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext) {
    await this.admin.unlock(id, auth.user.id, ctx);
    return this.detailsView(id);
  }

  @Post(':id/sessions/revoke')
  @RequireStepUp()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign someone out everywhere (US-28)' })
  @ApiErrors('NOT_FOUND')
  @ApiResponse({ status: 200, type: EndedDto })
  async revoke(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession, @Ctx() ctx: RequestContext) {
    return { ended: await this.admin.revokeSessions(id, auth.user.id, ctx) };
  }

  private async detailsView(id: string) {
    const { user, activeSessions } = await this.admin.details(id);
    return adminUserView(user, activeSessions);
  }
}
