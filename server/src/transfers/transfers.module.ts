import { Module } from '@nestjs/common';
import { RiskModule } from '../risk/risk.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { TransfersController } from './transfers.controller';
import { TransfersService } from './transfers.service';

@Module({
  imports: [RiskModule, TransactionsModule],
  controllers: [TransfersController],
  providers: [TransfersService],
})
export class TransfersModule {}
