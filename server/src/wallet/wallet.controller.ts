import { Controller, Get } from '@nestjs/common';
import { WalletService } from './wallet.service';
import { GetWalletDto } from './dto/get-wallet.dto';
import { ApiTags, ApiBearerAuth, ApiOkResponse } from '@nestjs/swagger';
import { CurrentUser } from 'src/common/decorators';
import type { AuthUser } from 'src/common/decorators';

@ApiTags('wallet')
@ApiBearerAuth()
@Controller('wallet')
export class WalletController {
  constructor(private readonly walletService: WalletService) {}
  @Get()
  @ApiOkResponse({ type: GetWalletDto })
  get(@CurrentUser() user: AuthUser) {
    return this.walletService.get(user.id);
  }
}
