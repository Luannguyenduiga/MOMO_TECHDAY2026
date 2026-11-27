import { Module } from '@nestjs/common';
import { AiCategorizerService } from './ai-categorizer.service';
import { TransactionsService } from './transactions.service';
import { TransactionsController } from './transactions.controller';

@Module({
  controllers: [TransactionsController],
  providers: [TransactionsService, AiCategorizerService],
  exports: [AiCategorizerService],
})
export class TransactionsModule {}
