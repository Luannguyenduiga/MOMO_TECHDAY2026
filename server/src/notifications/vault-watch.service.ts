import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { formatVnd } from '../common/time';
import { PrismaService } from '../prisma/prisma.service';
import { countReporters } from '../reports/report-count';
import { NotificationsService } from './notifications.service';

/**
 * Cron mỗi phút:
 * 1. Kiểm lại két: người nhận có báo cáo mới → cập nhật latestAlert + thông báo vault_alert.
 * 2. Két đến hạn → thông báo vault_ready (chỉ một lần). Không tự chuyển tiền cho người nhận.
 * 3. Đẩy Web Push cho thông báo đến hạn.
 * Mọi bước dùng UPDATE có điều kiện nên chạy lại hoặc chạy chồng không tạo thông báo trùng.
 */
@Injectable()
export class VaultWatchService {
  private readonly logger = new Logger(VaultWatchService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.runOnce();
    } catch (err) {
      this.logger.error(err);
    } finally {
      this.running = false;
    }
  }

  async runOnce(now = new Date()) {
    const alerts = await this.checkNewReports();
    const ready = await this.notifyReady(now);
    const pushed = await this.notifications.pushDue(now);
    return { alerts, ready, pushed };
  }

  async checkNewReports(): Promise<number> {
    const items = await this.prisma.vaultItem.findMany({
      where: { status: 'holding', recipientAccount: { not: null } },
      select: {
        id: true,
        userId: true,
        amount: true,
        recipientAccount: true,
        lastReportCount: true,
      },
    });
    let created = 0;
    for (const item of items) {
      const count = await countReporters(this.prisma, item.recipientAccount!);
      if (count <= item.lastReportCount) continue;
      const newReports = count - item.lastReportCount;
      const alert = `Tài khoản người nhận vừa bị ${newReports} người báo cáo thêm (tổng ${count})`;
      const { count: updated } = await this.prisma.vaultItem.updateMany({
        where: {
          id: item.id,
          lastReportCount: item.lastReportCount,
          status: 'holding',
        },
        data: { lastReportCount: count, latestAlert: alert },
      });
      if (updated !== 1) continue;
      await this.prisma.notification.create({
        data: {
          userId: item.userId,
          type: 'vault_alert',
          title: 'Người nhận khoản tiền trong két vừa bị báo cáo',
          body: `${alert}. Khoản ${formatVnd(item.amount)} vẫn an toàn trong két, bạn có thể trả về ví.`,
          action: { kind: 'open_vault', vaultItemId: item.id },
        },
      });
      created++;
    }
    return created;
  }

  async notifyReady(now: Date): Promise<number> {
    const items = await this.prisma.vaultItem.findMany({
      where: {
        status: 'holding',
        readyNotified: false,
        holdUntil: { lte: now },
      },
      select: { id: true, userId: true, amount: true, origin: true },
    });
    let created = 0;
    for (const item of items) {
      const { count } = await this.prisma.vaultItem.updateMany({
        where: { id: item.id, readyNotified: false },
        data: { readyNotified: true },
      });
      if (count !== 1) continue;
      await this.prisma.notification.create({
        data: {
          userId: item.userId,
          type: 'vault_ready',
          title: 'Khoản trong két đã hết thời gian chờ',
          body:
            item.origin === 'transfer'
              ? `Bạn có thể chuyển ${formatVnd(item.amount)} cho người nhận hoặc trả về ví. Tiền không tự chuyển đi.`
              : `Bạn có thể lấy ${formatVnd(item.amount)} về ví.`,
          action: { kind: 'open_vault', vaultItemId: item.id },
          sendAt: now,
        },
      });
      created++;
    }
    return created;
  }
}
