// wallet/wallet.service.ts
import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error';
import { PrismaService } from '../prisma/prisma.service';
import { GetWalletDto } from './dto/get-wallet.dto';

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<GetWalletDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { balance: true, vaultBalance: true },
    });
    // Token còn hạn nhưng user đã bị xoá (tài khoản dùng thử hết hạn)
    if (!user) throw new AppError('UNAUTHORIZED', 'Bạn cần đăng nhập lại');
    return user;
  }
}
