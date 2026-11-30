import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { WalletService } from './wallet.service';
import { TopupService } from './topup.service';
import { GetWalletDto } from './dto/get-wallet.dto';
import {
  CreateTopupDto,
  SepayWebhookDto,
  SimulatePaidDto,
  TopupOrderDto,
} from './dto/topup.dto';
import { ApiTags, ApiBearerAuth, ApiOkResponse } from '@nestjs/swagger';
import { CurrentUser, Public } from '../common/decorators';
import type { AuthUser } from '../common/decorators';

@ApiTags('wallet')
@ApiBearerAuth()
@Controller('wallet')
export class WalletController {
  constructor(
    private readonly walletService: WalletService,
    private readonly topup: TopupService,
  ) {}

  @Get()
  @ApiOkResponse({ type: GetWalletDto })
  get(@CurrentUser() user: AuthUser) {
    return this.walletService.get(user.id);
  }

  /** Tạo đơn nạp + mã QR (hết hạn sau 15 phút). */
  @Post('topup')
  @ApiOkResponse({ type: TopupOrderDto })
  createTopup(@CurrentUser() user: AuthUser, @Body() dto: CreateTopupDto) {
    return this.topup.create(user.id, dto.amount);
  }

  /** Client hỏi định kỳ để biết ngân hàng đã xác nhận chưa. */
  @Get('topup/:id')
  @ApiOkResponse({ type: TopupOrderDto })
  getTopup(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.topup.get(user.id, id);
  }

  @Post('topup/:id/cancel')
  @HttpCode(200)
  @ApiOkResponse({ type: TopupOrderDto })
  cancelTopup(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.topup.cancel(user.id, id);
  }

  /** Chỉ ở TOPUP_MODE=simulated: giả lập ngân hàng báo đã nhận tiền. */
  @Post('topup/:id/simulate-paid')
  @HttpCode(200)
  @ApiOkResponse({ type: TopupOrderDto })
  simulatePaid(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: SimulatePaidDto,
  ) {
    return this.topup.simulatePaid(user.id, id, dto.bank);
  }

  /** Webhook SePay (TOPUP_MODE=sepay). Header: `Authorization: Apikey <SEPAY_WEBHOOK_KEY>`. */
  @Public()
  @Post('topup-webhook/sepay')
  @HttpCode(200)
  sepayWebhook(
    @Headers('authorization') auth: string | undefined,
    @Body() body: SepayWebhookDto,
  ) {
    return this.topup.handleSepay(auth, body);
  }
}
