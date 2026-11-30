import { Injectable } from '@nestjs/common';
import type { Prisma, VaultItem } from '@prisma/client';
import {
  creditInternalRecipient,
  isInternal,
} from '../accounts/internal-transfer';
import type { Party } from '../ai-client/ai-client.types';
import { ActionTokenService } from '../auth/action-token.service';
import { AppError } from '../common/app-error';
import { toVNIso } from '../common/time';
import { PrismaService } from '../prisma/prisma.service';
import { countReporters } from '../reports/report-count';
import { AiCategorizerService } from '../transactions/ai-categorizer.service';
import { resolveCategory } from '../transactions/category';
import { VaultItemDto } from './dto/vault.dto';

export function toVaultDto(v: VaultItem): VaultItemDto {
  return {
    id: v.id,
    amount: v.amount,
    origin: v.origin,
    recipient: (v.recipient as Party | null) ?? null,
    holdUntil: toVNIso(v.holdUntil),
    status: v.status,
    latestAlert: v.latestAlert,
    createdAt: toVNIso(v.createdAt),
  };
}

/** Trừ ví, cộng két trong cùng transaction; điều kiện số dư nằm trong câu UPDATE. */
export async function moveWalletToVault(
  tx: Prisma.TransactionClient,
  userId: string,
  amount: number,
): Promise<void> {
  const { count } = await tx.user.updateMany({
    where: { id: userId, balance: { gte: amount } },
    data: {
      balance: { decrement: amount },
      vaultBalance: { increment: amount },
    },
  });
  if (count !== 1) throw new AppError('INSUFFICIENT_BALANCE', 'Số dư không đủ');
}

/** Tạo khoản trong két; với khoản chuyển tiền thì ghi lại số báo cáo hiện có để cron so sánh. */
export async function createVaultItem(
  tx: Prisma.TransactionClient,
  data: {
    userId: string;
    amount: number;
    holdHours: number;
    origin: 'transfer' | 'deposit';
    recipient?: Party;
    checkId?: string;
  },
): Promise<VaultItem> {
  const lastReportCount = data.recipient
    ? await countReporters(tx, data.recipient.account)
    : 0;
  return tx.vaultItem.create({
    data: {
      userId: data.userId,
      amount: data.amount,
      origin: data.origin,
      recipient: data.recipient ?? undefined,
      recipientAccount: data.recipient?.account,
      checkId: data.checkId,
      holdUntil: new Date(Date.now() + data.holdHours * 3600_000),
      lastReportCount,
    },
  });
}

@Injectable()
export class VaultService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: ActionTokenService,
    private readonly categorizer: AiCategorizerService,
  ) {}

  async list(userId: string): Promise<VaultItemDto[]> {
    const rows = await this.prisma.vaultItem.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }],
    });
    return rows.map(toVaultDto);
  }

  async deposit(
    userId: string,
    amount: number,
    holdHours: number,
    webauthnToken: string,
  ): Promise<VaultItemDto> {
    const item = await this.prisma.$transaction(async (tx) => {
      await this.tokens.consume(tx, userId, webauthnToken, 'vault_deposit');
      await moveWalletToVault(tx, userId, amount);
      return createVaultItem(tx, {
        userId,
        amount,
        holdHours,
        origin: 'deposit',
      });
    });
    return toVaultDto(item);
  }

  /**
   * Lấy tiền ra.
   * - wallet: lúc nào cũng được.
   * - recipient: chỉ khoản đến từ chuyển tiền, và chỉ khi đã qua holdUntil (không tự chuyển).
   */
  async release(
    userId: string,
    id: string,
    target: 'wallet' | 'recipient',
    webauthnToken: string,
    now = new Date(),
  ): Promise<VaultItemDto & { transactionId?: string }> {
    const result = await this.prisma.$transaction(async (tx) => {
      const item = await tx.vaultItem.findFirst({ where: { id, userId } });
      if (!item)
        throw new AppError('NOT_FOUND', 'Không tìm thấy khoản trong két');
      if (item.status !== 'holding') {
        throw new AppError('ALREADY_RELEASED', 'Khoản này đã được lấy ra');
      }
      if (target === 'recipient') {
        if (item.origin !== 'transfer' || !item.recipient) {
          throw new AppError(
            'VALIDATION_ERROR',
            'Khoản tự gửi chỉ có thể trả về ví',
          );
        }
        if (now.getTime() < item.holdUntil.getTime()) {
          throw new AppError(
            'VAULT_LOCKED',
            `Chưa hết thời gian chờ, mở lúc ${toVNIso(item.holdUntil)}`,
          );
        }
      }

      await this.tokens.consume(tx, userId, webauthnToken, 'vault_release');

      // Chuyển trạng thái có điều kiện: hai request cùng lúc chỉ một request thành công
      const { count } = await tx.vaultItem.updateMany({
        where: { id, userId, status: 'holding' },
        data: {
          status:
            target === 'wallet' ? 'released_wallet' : 'released_recipient',
          releasedAt: now,
        },
      });
      if (count !== 1)
        throw new AppError('ALREADY_RELEASED', 'Khoản này đã được lấy ra');

      let transactionId: string | undefined;
      if (target === 'wallet') {
        await tx.user.update({
          where: { id: userId },
          data: {
            vaultBalance: { decrement: item.amount },
            balance: { increment: item.amount },
          },
        });
      } else {
        const party = item.recipient as Party;
        await tx.user.update({
          where: { id: userId },
          data: { vaultBalance: { decrement: item.amount } },
        });
        const note = 'Chuyen tien tu ket an toan';
        const created = await tx.transaction.create({
          data: {
            userId,
            type: 'out',
            amount: item.amount,
            counterpartyName: party.name,
            counterpartyAccount: party.account,
            counterpartyBank: party.bank,
            note,
            ...(await resolveCategory(tx, userId, party, note)),
          },
        });
        transactionId = created.id;
        if (isInternal(party.bank)) {
          await creditInternalRecipient(tx, {
            senderId: userId,
            account: party.account,
            amount: item.amount,
            note,
          });
        }
        if (item.checkId) {
          await tx.transfer.updateMany({
            where: { checkId: item.checkId, userId },
            data: { status: 'sent', transactionId },
          });
        }
      }

      const updated = await tx.vaultItem.findUniqueOrThrow({ where: { id } });
      return {
        ...toVaultDto(updated),
        ...(transactionId ? { transactionId } : {}),
      };
    });
    // Chuyển cho người nhận tạo giao dịch mới: luật không bắt được thì AI phân loại lại ở nền
    if (result.transactionId)
      this.categorizer.enqueue(userId, [result.transactionId]);
    return result;
  }
}
