import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiErrors } from '../common/api-docs';
import { Ctx, RequestContext } from '../common/request-context';
import { TokenDto } from '../dtos';
import { SecurityService } from '../services/security.service';
import { NotMeDto, notMeView } from '../views';

@ApiTags('Security')
@Controller('security')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class SecurityController {
  constructor(private readonly security: SecurityService) {}

  @Post('not-me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "US-25: 'This wasn't me'. Signs the account out everywhere and tells IT" })
  @ApiErrors('LINK_INVALID')
  @ApiResponse({ status: 200, type: NotMeDto })
  async notMe(@Body() dto: TokenDto, @Ctx() ctx: RequestContext) {
    return notMeView(await this.security.notMe(dto.token, ctx));
  }
}
