import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrors } from '../common/api-docs';
import { Auth, RequireSession } from '../common/auth.guard';
import { VaultItemCreateDto, VaultItemUpdateDto, VaultListQuery } from '../dtos';
import { ResolvedSession } from '../services/sessions.service';
import { VaultService } from '../services/vault.service';
import {
  PurgedDto,
  purgedView,
  TrashedDto,
  trashedView,
  TrashItemDto,
  trashItemView,
  VaultItemDto,
  vaultItemView,
  VaultListDto,
  vaultListView,
} from '../views';

@ApiTags('Vault')
@Controller('vault')
@RequireSession('full')
export class VaultController {
  constructor(private readonly vault: VaultService) {}

  @Get('items')
  @ApiOperation({ summary: 'List my items, or the changes since a revision (including deletions)' })
  @ApiResponse({ status: 200, type: VaultListDto })
  async list(@Query() query: VaultListQuery, @Auth() auth: ResolvedSession) {
    const { revision, items } = await this.vault.list(auth.user.id, query.since);
    return vaultListView(revision, items);
  }

  @Get('items/:id')
  @ApiOperation({ summary: 'One item' })
  @ApiResponse({ status: 200, type: VaultItemDto })
  @ApiErrors('NOT_FOUND')
  async get(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession) {
    return vaultItemView(await this.vault.get(auth.user.id, id));
  }

  @Post('items')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add an item (US-10)' })
  @ApiResponse({ status: 201, type: VaultItemDto })
  @ApiErrors('VAULT_FULL')
  async create(@Body() dto: VaultItemCreateDto, @Auth() auth: ResolvedSession) {
    return vaultItemView(await this.vault.create(auth.user.id, dto.encryptedData));
  }

  @Put('items/:id')
  @ApiOperation({ summary: 'Update an item (US-12); 409 if it changed elsewhere first' })
  @ApiResponse({ status: 200, type: VaultItemDto })
  @ApiErrors('VAULT_CONFLICT', 'NOT_FOUND', 'VAULT_FULL')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: VaultItemUpdateDto, @Auth() auth: ResolvedSession) {
    return vaultItemView(await this.vault.update(auth.user.id, id, dto.encryptedData, dto.revision));
  }

  @Delete('items/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-13: move an item to the trash. It can be restored for 30 days' })
  @ApiErrors('NOT_FOUND')
  @ApiResponse({ status: 200, type: TrashedDto })
  async remove(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession) {
    return trashedView(await this.vault.trash(auth.user.id, id));
  }

  @Get('trash')
  @ApiOperation({ summary: 'US-13: items in the trash, with the date each will be deleted for good' })
  @ApiResponse({ status: 200, type: [TrashItemDto] })
  async trash(@Auth() auth: ResolvedSession) {
    return (await this.vault.listTrash(auth.user.id)).map(trashItemView);
  }

  @Post('items/:id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-13: restore an item from the trash' })
  @ApiResponse({ status: 200, type: VaultItemDto })
  @ApiErrors('NOT_FOUND', 'VAULT_FULL')
  async restore(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession) {
    return vaultItemView(await this.vault.restore(auth.user.id, id));
  }

  @Delete('trash/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'US-13: delete an item from the trash for good' })
  @ApiErrors('NOT_FOUND')
  @ApiResponse({ status: 200, type: PurgedDto })
  async purge(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: ResolvedSession) {
    return purgedView(await this.vault.purge(auth.user.id, id));
  }
}
