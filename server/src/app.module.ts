import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AiClientModule } from './ai-client/ai-client.module';
import { AppController } from './app.controller';
import { AssistantModule } from './assistant/assistant.module';
import { AuthModule } from './auth/auth.module';
import { InsightsModule } from './insights/insights.module';
import { LinkCheckModule } from './link-check/link-check.module';
import { MiddlewareModule } from './middleware/middleware.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { QuickCheckModule } from './quick-check/quick-check.module';
import { ReportsModule } from './reports/reports.module';
import { TransactionsModule } from './transactions/transactions.module';
import { TransfersModule } from './transfers/transfers.module';
import { VaultModule } from './vault/vault.module';
import { WalletModule } from './wallet/wallet.module';
import { AccountsModule } from './accounts/accounts.module';
import { WebauthnModule } from './webauthn/webauthn.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    PrismaModule,
    AiClientModule,
    AuthModule,
    WalletModule,
    AccountsModule,
    TransactionsModule,
    TransfersModule,
    WebauthnModule,
    VaultModule,
    QuickCheckModule,
    LinkCheckModule,
    InsightsModule,
    AssistantModule,
    ReportsModule,
    NotificationsModule,
    MiddlewareModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
