import { Module } from '@nestjs/common';
import { LinkCheckModule } from '../link-check/link-check.module';
import { RiskModule } from '../risk/risk.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { TransfersController } from './transfers.controller';
import { TransfersService } from './transfers.service';

@Module({
  imports: [RiskModule, TransactionsModule, LinkCheckModule],
  controllers: [TransfersController],
  providers: [TransfersService],
})
export class TransfersModule {}
