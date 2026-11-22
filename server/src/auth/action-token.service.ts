import { Injectable } from '@nestjs/common';
import type { ActionPurpose, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { AppError } from '../common/app-error';
import { PrismaService } from '../prisma/prisma.service';

/** webauthnToken: hiệu lực 2 phút, dùng 1 lần, gắn với user và purpose. */
export const ACTION_TOKEN_TTL_MS = 2 * 60_000; // 2 minutes for webauthn token, used once, associated with user and purpose

@Injectable()
export class ActionTokenService {
  constructor(private readonly prisma: PrismaService) {}

  async issue(userId: string, purpose: ActionPurpose): Promise<string> {
    const token = `wa_${randomBytes(24).toString('base64url')}`;
    await this.prisma.actionToken.create({
      data: {
        token,
        userId,
        purpose,
        expiresAt: new Date(Date.now() + ACTION_TOKEN_TTL_MS),
      },
    });
    return token;
  }

  /**
   * Đánh dấu đã dùng trong cùng transaction với thao tác tiền.
   * Điều kiện nằm trong câu UPDATE, nên hai request cùng token chỉ một request thành công.
   */
  async consume(
    tx: Prisma.TransactionClient,
    userId: string,
    token: string | undefined,
    purpose: ActionPurpose,
  ): Promise<void> {
    if (!token) {
      throw new AppError('WEBAUTHN_REQUIRED', 'Cần xác thực Face ID hoặc PIN');
    }
    const { count } = await tx.actionToken.updateMany({
      where: {
        token,
        userId,
        purpose,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { usedAt: new Date() },
    });
    if (count !== 1) {
      throw new AppError(
        'WEBAUTHN_INVALID',
        'Xác thực đã hết hạn hoặc không hợp lệ, vui lòng xác thực lại',
      );
    }
  }
}
