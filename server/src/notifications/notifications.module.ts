import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { VaultWatchService } from './vault-watch.service';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, VaultWatchService],
  exports: [NotificationsService, VaultWatchService],
})
export class NotificationsModule {}
