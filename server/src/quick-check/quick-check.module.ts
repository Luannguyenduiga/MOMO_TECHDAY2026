import { Module } from '@nestjs/common';
import { RiskModule } from '../risk/risk.module';
import { QuickCheckController } from './quick-check.controller';
import { QuickCheckService } from './quick-check.service';

@Module({
  imports: [RiskModule],
  controllers: [QuickCheckController],
  providers: [QuickCheckService],
})
export class QuickCheckModule {}
