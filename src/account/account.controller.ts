import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Auth, RequireSession } from '../common/auth.guard';
import { ResolvedSession } from '../common/sessions.service';
import { Passkey } from '../entities';

@ApiTags('Account')
@Controller('account')
@RequireSession('full')
export class AccountController {
  constructor(@InjectRepository(Passkey) private readonly passkeys: Repository<Passkey>) {}

  @Get()
  @ApiOperation({ summary: 'My profile and registered devices' })
  async me(@Auth() { user }: ResolvedSession) {
    const devices = await this.passkeys.find({ where: { userId: user.id }, order: { createdAt: 'ASC' } });
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
      devices: devices.map((d) => ({ id: d.id, deviceName: d.deviceName, createdAt: d.createdAt, lastUsedAt: d.lastUsedAt })),
    };
  }
}
