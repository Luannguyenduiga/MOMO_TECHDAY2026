import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Notification } from '@prisma/client';
import * as webpush from 'web-push';
import { AppError } from '../common/app-error';
import { toVNIso } from '../common/time';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationDto, PushSubscribeDto } from './dto/notification.dto';

const LIST_LIMIT = 50;

/**
 * `createdAt` trả cho FE là lúc thông báo hiện ra với người dùng (`sendAt`), không phải lúc tạo bản ghi:
 * thông báo nhắc lại được tạo ngay lúc chuyển tiền nhưng 15 phút sau mới hiện. Danh sách cũng sắp theo `sendAt`.
 */
export function toNotificationDto(n: Notification): NotificationDto {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    action: n.action ?? null,
    createdAt: toVNIso(n.sendAt),
    read: n.read,
  };
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  readonly pushEnabled: boolean;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    const pub = config.get<string>('VAPID_PUBLIC_KEY');
    const priv = config.get<string>('VAPID_PRIVATE_KEY');
    this.pushEnabled = Boolean(pub && priv);
    if (pub && priv) {
      const subject = `https://${config.get<string>('APP_DOMAIN') ?? 'localhost'}`;
      webpush.setVapidDetails(subject, pub, priv);
    }
  }

  /** Chỉ trả thông báo đã đến hạn (sendAt <= now), mới nhất trước. */
  async list(userId: string, now = new Date()): Promise<NotificationDto[]> {
    const rows = await this.prisma.notification.findMany({
      where: { userId, sendAt: { lte: now } },
      orderBy: { sendAt: 'desc' },
      take: LIST_LIMIT,
    });
    return rows.map(toNotificationDto);
  }

  async markRead(
    userId: string,
    id: string,
    now = new Date(),
  ): Promise<NotificationDto> {
    const { count } = await this.prisma.notification.updateMany({
      where: { id, userId, sendAt: { lte: now } },
      data: { read: true },
    });
    if (count !== 1)
      throw new AppError('NOT_FOUND', 'Không tìm thấy thông báo');
    return toNotificationDto(
      await this.prisma.notification.findUniqueOrThrow({ where: { id } }),
    );
  }

  /** Một endpoint chỉ thuộc một người dùng: đăng ký lại trên máy khác người thì chuyển chủ. */
  async subscribe(userId: string, dto: PushSubscribeDto) {
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: dto.endpoint },
      create: {
        userId,
        endpoint: dto.endpoint,
        keys: { p256dh: dto.keys.p256dh, auth: dto.keys.auth },
      },
      update: {
        userId,
        keys: { p256dh: dto.keys.p256dh, auth: dto.keys.auth },
      },
    });
    return { ok: true, pushEnabled: this.pushEnabled };
  }

  /** Gửi Web Push cho thông báo đến hạn. Lỗi push chỉ ghi log, không ảnh hưởng giao dịch. */
  async pushDue(now = new Date()): Promise<number> {
    const due = await this.prisma.notification.findMany({
      where: { pushedAt: null, sendAt: { lte: now } },
      orderBy: { sendAt: 'asc' },
      take: 100,
      include: { user: { select: { pushSubscriptions: true } } },
    });
    let sent = 0;
    for (const n of due) {
      // Đánh dấu trước, có điều kiện: hai lần cron chạy chồng nhau không gửi trùng
      const { count } = await this.prisma.notification.updateMany({
        where: { id: n.id, pushedAt: null },
        data: { pushedAt: now },
      });
      if (count !== 1 || !this.pushEnabled) continue;
      for (const sub of n.user.pushSubscriptions) {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: sub.keys as { p256dh: string; auth: string },
            },
            JSON.stringify({ title: n.title, body: n.body, action: n.action }),
            { TTL: 3600 },
          );
          sent++;
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          // 404/410: trình duyệt đã huỷ đăng ký
          if (status === 404 || status === 410) {
            await this.prisma.pushSubscription.deleteMany({
              where: { id: sub.id },
            });
          } else {
            this.logger.warn(`Web Push lỗi: ${status ?? (err as Error).name}`);
          }
        }
      }
    }
    return sent;
  }
}
