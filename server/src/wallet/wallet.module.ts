import { Module } from '@nestjs/common';
import { WalletService } from './wallet.service';
import { WalletController } from './wallet.controller';
import { TopupService } from './topup.service';

@Module({
  controllers: [WalletController],
  providers: [WalletService, TopupService],
})
export class WalletModule {}
