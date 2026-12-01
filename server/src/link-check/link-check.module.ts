import { Module } from '@nestjs/common';
import { RiskModule } from '../risk/risk.module';
import { LinkCheckController } from './link-check.controller';
import { LinkCheckService } from './link-check.service';
import { LinkInspector } from './link-inspector';

@Module({
  imports: [RiskModule],
  controllers: [LinkCheckController],
  providers: [LinkCheckService, LinkInspector],
  exports: [LinkCheckService],
})
export class LinkCheckModule {}
