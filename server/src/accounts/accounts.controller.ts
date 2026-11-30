import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { CurrentUser } from '../common/decorators';
import type { AuthUser } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';
import {
  KHOANDA_BANK,
  findInternalRecipient,
  toAccountName,
} from './internal-transfer';

class LookupQueryDto {
  @ApiProperty({ example: '8868000001' })
  @Matches(/^\d{10}$/, { message: 'Số tài khoản KHOANDA gồm 10 chữ số' })
  account!: string;
}

class LookupResultDto {
  @ApiProperty({ example: '8868000001' }) account!: string;
  @ApiProperty({ example: KHOANDA_BANK }) bank!: string;
  @ApiProperty({ example: 'NGUYEN THANH LUAN' }) name!: string;
}

@ApiTags('accounts')
@ApiBearerAuth()
@Controller('accounts')
export class AccountsController {
  constructor(private readonly prisma: PrismaService) {}

  /** Nhập số tài khoản KHOANDA → hiện tên chủ tài khoản trước khi chuyển. */
  @Get('lookup')
  @ApiOkResponse({ type: LookupResultDto })
  async lookup(
    @CurrentUser() user: AuthUser,
    @Query() q: LookupQueryDto,
  ): Promise<LookupResultDto> {
    const found = await findInternalRecipient(this.prisma, user.id, q.account);
    return {
      account: found.accountNumber,
      bank: KHOANDA_BANK,
      name: toAccountName(found.name),
    };
  }
}
