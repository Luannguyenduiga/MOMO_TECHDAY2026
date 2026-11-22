import { Injectable } from '@nestjs/common';
import type { ActionPurpose } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { AppError } from '../common/app-error';
import { PrismaService } from '../prisma/prisma.service';
import { ActionTokenService } from './action-token.service';

/** Sai PIN quá 5 lần thì khoá tạm. */
export const PIN_MAX_ATTEMPTS = 5;
export const PIN_LOCK_MS = 5 * 60_000;

/** PIN dự phòng cho máy không có Face ID/vân tay. Kiểm ở backend, lưu dạng bcrypt. */
@Injectable()
export class PinService {
  /** Đếm sai theo user, trong bộ nhớ (một instance backend). */
  private readonly failures = new Map<
    string,
    { count: number; until: number }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: ActionTokenService,
  ) {}

  async set(
    userId: string,
    pin: string,
    currentPin?: string,
  ): Promise<{ ok: true }> {
    const user = await this.getUser(userId);
    if (user.pinHash) {
      // Đổi PIN phải nhập đúng PIN cũ
      if (!currentPin) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Vui lòng nhập PIN hiện tại để đổi PIN',
        );
      }
      await this.check(userId, user.pinHash, currentPin);
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { pinHash: await bcrypt.hash(pin, 10) },
    });
    return { ok: true };
  }

  async verify(
    userId: string,
    pin: string,
    purpose: ActionPurpose,
  ): Promise<{ webauthnToken: string }> {
    const user = await this.getUser(userId);
    if (!user.pinHash) {
      throw new AppError('WEBAUTHN_INVALID', 'Bạn chưa đặt PIN');
    }
    await this.check(userId, user.pinHash, pin);
    return { webauthnToken: await this.tokens.issue(userId, purpose) };
  }

  private async check(
    userId: string,
    hash: string,
    pin: string,
  ): Promise<void> {
    const now = Date.now();
    const f = this.failures.get(userId);
    if (f && f.count >= PIN_MAX_ATTEMPTS && f.until > now) {
      throw new AppError(
        'TOO_MANY_REQUESTS',
        'Bạn nhập sai PIN quá nhiều lần, thử lại sau 5 phút',
      );
    }
    if (await bcrypt.compare(pin, hash)) {
      this.failures.delete(userId);
      return;
    }
    const count = f && f.until > now ? f.count + 1 : 1;
    this.failures.set(userId, { count, until: now + PIN_LOCK_MS });
    throw new AppError('WEBAUTHN_INVALID', 'PIN không đúng');
  }

  private async getUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { pinHash: true },
    });
    if (!user) throw new AppError('UNAUTHORIZED', 'Bạn cần đăng nhập lại');
    return user;
  }
}
