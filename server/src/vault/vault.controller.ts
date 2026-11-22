import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators';
import { DepositDto, ReleaseDto, VaultItemDto } from './dto/vault.dto';
import { VaultService } from './vault.service';

@ApiTags('vault')
@ApiBearerAuth()
@Controller('vault')
export class VaultController {
  constructor(private readonly vault: VaultService) {}

  @Get()
  @ApiOkResponse({ type: VaultItemDto, isArray: true })
  list(@CurrentUser() user: AuthUser) {
    return this.vault.list(user.id);
  }

  @Post('deposit')
  @HttpCode(201)
  @ApiOkResponse({ type: VaultItemDto })
  deposit(@CurrentUser() user: AuthUser, @Body() dto: DepositDto) {
    return this.vault.deposit(
      user.id,
      dto.amount,
      dto.holdHours,
      dto.webauthnToken,
    );
  }

  @Post(':id/release')
  @HttpCode(200)
  @ApiOkResponse({ type: VaultItemDto })
  release(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ReleaseDto,
  ) {
    return this.vault.release(user.id, id, dto.target, dto.webauthnToken);
  }
}
