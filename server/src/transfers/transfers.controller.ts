import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators';
import { TransferActionDto, TransferCheckDto } from './dto/transfer.dto';
import { TransfersService } from './transfers.service';

@ApiTags('transfers')
@ApiBearerAuth()
@Controller('transfers')
export class TransfersController {
  constructor(private readonly transfers: TransfersService) {}

  /** Kiểm trước khi chuyển: trả RiskResult kèm checkId (hiệu lực 10 phút). */
  @Post('check')
  @HttpCode(200)
  check(@CurrentUser() user: AuthUser, @Body() dto: TransferCheckDto) {
    return this.transfers.check(user.id, dto);
  }

  /** Thực hiện lựa chọn: send | vault | cancel. */
  @Post()
  @HttpCode(200)
  act(@CurrentUser() user: AuthUser, @Body() dto: TransferActionDto) {
    return this.transfers.act(user.id, dto);
  }
}
