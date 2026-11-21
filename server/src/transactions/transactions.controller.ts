import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { TransactionsService } from './transactions.service';
import { UpdateTransactionDto, TransactionDto } from './dto/transaction.dto';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from 'src/common/decorators';

@ApiBearerAuth()
@ApiTags('transactions')
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @HttpCode(200)
  @ApiOkResponse({ description: 'Danh sách giao dịch thành công' })
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: TransactionDto) {
    return this.transactionsService.list(user.id, q);
  }

  // Update the category of a transaction
  @ApiOkResponse({ description: 'Cập nhật nhóm chi tiêu thành công' })
  @Patch(':id/category')
  updateCategory(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateTransactionDto,
  ) {
    return this.transactionsService.updateCategory(user.id, id, dto);
  }
}
