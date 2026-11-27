import { Module } from '@nestjs/common';
import { TransactionsModule } from '../transactions/transactions.module';
import { VaultController } from './vault.controller';
import { VaultService } from './vault.service';

@Module({
  imports: [TransactionsModule],
  controllers: [VaultController],
  providers: [VaultService],
  exports: [VaultService],
})
export class VaultModule {}
