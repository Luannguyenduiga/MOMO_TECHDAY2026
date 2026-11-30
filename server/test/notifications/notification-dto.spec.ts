import type { Notification } from '@prisma/client';
import { toVNIso } from '../../src/common/time';
import { toNotificationDto } from '../../src/notifications/notifications.service';

describe('toNotificationDto', () => {
  it('createdAt là lúc thông báo hiện ra (sendAt), không phải lúc tạo bản ghi', () => {
    const created = new Date('2026-12-01T10:00:00Z');
    const shown = new Date('2026-12-01T10:15:00Z'); // nhắc lại 15 phút sau khi chuyển
    const n = {
      id: 'n1',
      userId: 'u1',
      type: 'transfer_followup',
      title: 't',
      body: 'b',
      action: null,
      read: false,
      sendAt: shown,
      pushedAt: null,
      createdAt: created,
    } as unknown as Notification;

    expect(toNotificationDto(n).createdAt).toBe(toVNIso(shown));
  });
});
