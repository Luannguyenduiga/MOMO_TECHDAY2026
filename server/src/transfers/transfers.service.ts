import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma, TransferCheck } from '@prisma/client';
import {
  KHOANDA_BANK,
  creditInternalRecipient,
  findInternalRecipient,
  isInternal,
  toAccountName,
} from '../accounts/internal-transfer';
import { AiClientService } from '../ai-client/ai-client.service';
import type { Party } from '../ai-client/ai-client.types';
import { fallbackExplanation } from '../ai-client/fallback';
import { ActionTokenService } from '../auth/action-token.service';
import { AppError } from '../common/app-error';
import { formatVnd } from '../common/time';
import { PrismaService } from '../prisma/prisma.service';
import { RiskService } from '../risk/risk.service';
import { AiCategorizerService } from '../transactions/ai-categorizer.service';
import { resolveCategory } from '../transactions/category';
import { createVaultItem, moveWalletToVault } from '../vault/vault.service';
import { TransferActionDto, TransferCheckDto } from './dto/transfer.dto';

export const CHECK_TTL_MS = 10 * 60_000;
/** Nhắc lại sau khi chuyển khoản rủi ro cao; demo có thể đặt 60 qua biến môi trường. */
const DEFAULT_FOLLOWUP_SECONDS = 15 * 60;

type CheckPayload = {
  recipient: Party;
  amount: number;
  note: string;
  sourceUrl?: string;
};

@Injectable()
export class TransfersService {
  private readonly followupSeconds: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly risk: RiskService,
    private readonly ai: AiClientService,
    private readonly tokens: ActionTokenService,
    private readonly categorizer: AiCategorizerService,
    config: ConfigService,
  ) {
    const v = Number(config.get('FOLLOWUP_DELAY_SECONDS'));
    this.followupSeconds =
      Number.isFinite(v) && v > 0 ? v : DEFAULT_FOLLOWUP_SECONDS;
  }

  /** Chấm luật → AI giải thích (hoặc câu dự phòng) → lưu TransferCheck 10 phút. */
  async check(userId: string, dto: TransferCheckDto) {
    const payload: CheckPayload = {
      recipient: {
        account: dto.recipient.account.trim(),
        bank: dto.recipient.bank.trim(),
        name: dto.recipient.name.trim(),
      },
      amount: dto.amount,
      note: dto.note?.trim() ?? '',
      ...(dto.sourceUrl ? { sourceUrl: dto.sourceUrl.trim() } : {}),
    };
    // Người nhận KHOANDA: phải có thật, và dùng tên thật của chủ tài khoản thay cho tên người dùng gõ
    if (isInternal(payload.recipient.bank)) {
      const r = await findInternalRecipient(
        this.prisma,
        userId,
        payload.recipient.account,
      );
      payload.recipient = {
        account: r.accountNumber,
        bank: KHOANDA_BANK,
        name: toAccountName(r.name),
      };
    }
    const assessment = await this.risk.assessTransfer(userId, payload);

    // Rủi ro thấp thì không gọi AI: giao dịch bình thường không phải chờ, dùng câu soạn sẵn
    const ai =
      assessment.level !== 'low'
        ? await this.ai.explainRisk(userId, {
            riskScore: assessment.riskScore,
            level: assessment.level,
            reasons: assessment.reasons,
            transfer: payload,
          })
        : null;
    const explanation =
      ai?.explanation ??
      fallbackExplanation(assessment.level, assessment.reasons);
    const scamMatch = ai?.scamMatch;

    const check = await this.prisma.transferCheck.create({
      data: {
        userId,
        payload,
        riskScore: assessment.riskScore,
        level: assessment.level,
        reasons: assessment.reasons,
        explanation,
        scamMatch,
        aiUsed: ai !== null,
        expiresAt: new Date(Date.now() + CHECK_TTL_MS),
      },
    });

    return {
      checkId: check.id,
      riskScore: assessment.riskScore,
      level: assessment.level,
      reasons: assessment.reasons,
      explanation,
      ...(scamMatch ? { scamMatch } : {}),
      unlockAfterSeconds: assessment.unlockAfterSeconds,
      aiUsed: ai !== null,
    };
  }

  async act(userId: string, dto: TransferActionDto) {
    let sentTxId: string | undefined;
    const result = await this.prisma.$transaction(async (tx) => {
      const check = await this.claimCheck(tx, userId, dto);
      const payload = check.payload as unknown as CheckPayload;

      if (dto.action === 'cancel') return { status: 'cancelled' as const };

      if (dto.action === 'vault') {
        await this.tokens.consume(
          tx,
          userId,
          dto.webauthnToken,
          'vault_deposit',
        );
        await moveWalletToVault(tx, userId, payload.amount);
        const item = await createVaultItem(tx, {
          userId,
          amount: payload.amount,
          holdHours: dto.holdHours ?? 24,
          origin: 'transfer',
          recipient: payload.recipient,
          checkId: check.id,
        });
        const transfer = await tx.transfer.create({
          data: {
            userId,
            checkId: check.id,
            amount: payload.amount,
            recipient: payload.recipient,
            status: 'vaulted',
          },
        });
        return {
          status: 'vaulted' as const,
          transferId: transfer.id,
          vaultItemId: item.id,
        };
      }

      // send: trừ ví có điều kiện, không để số dư âm khi hai request cùng lúc
      const { count } = await tx.user.updateMany({
        where: { id: userId, balance: { gte: payload.amount } },
        data: { balance: { decrement: payload.amount } },
      });
      if (count !== 1)
        throw new AppError('INSUFFICIENT_BALANCE', 'Số dư không đủ');

      const txRow = await tx.transaction.create({
        data: {
          userId,
          type: 'out',
          amount: payload.amount,
          counterpartyName: payload.recipient.name,
          counterpartyAccount: payload.recipient.account,
          counterpartyBank: payload.recipient.bank,
          note: payload.note,
          ...(await resolveCategory(
            tx,
            userId,
            payload.recipient,
            payload.note,
          )),
        },
      });
      sentTxId = txRow.id;
      // Chuyển nội bộ: cộng cho người nhận ngay trong transaction này (lỗi thì hoàn cả lệnh)
      if (isInternal(payload.recipient.bank)) {
        await creditInternalRecipient(tx, {
          senderId: userId,
          account: payload.recipient.account,
          amount: payload.amount,
          note: payload.note,
        });
      }
      const transfer = await tx.transfer.create({
        data: {
          userId,
          checkId: check.id,
          transactionId: txRow.id,
          amount: payload.amount,
          recipient: payload.recipient,
          status: 'sent',
        },
      });
      if (check.level === 'high') {
        await tx.notification.create({
          data: {
            userId,
            type: 'transfer_followup',
            title: `Bạn vừa chuyển ${formatVnd(payload.amount)} cho tài khoản lạ`,
            body: 'Nếu thấy không ổn, bấm vào đây để xem cách xử lý và báo cáo tài khoản.',
            action: { kind: 'open_scam_help', transferId: transfer.id },
            sendAt: new Date(Date.now() + this.followupSeconds * 1000),
          },
        });
      }
      return { status: 'sent' as const, transferId: transfer.id };
    });
    // Sau khi đã lưu: luật không bắt được thì AI phân loại lại ở nền
    if (sentTxId) this.categorizer.enqueue(userId, [sentTxId]);
    return result;
  }

  /**
   * Kiểm và đánh dấu đã dùng TransferCheck ngay trong transaction.
   * Điều kiện nằm trong câu UPDATE nên một check chỉ dùng được 1 lần kể cả khi gửi trùng.
   */
  private async claimCheck(
    tx: Prisma.TransactionClient,
    userId: string,
    dto: TransferActionDto,
  ): Promise<TransferCheck> {
    const check = await tx.transferCheck.findFirst({
      where: { id: dto.checkId, userId },
    });
    if (!check) throw new AppError('NOT_FOUND', 'Không tìm thấy lượt kiểm tra');
    if (check.usedAt)
      throw new AppError(
        'CHECK_ALREADY_USED',
        'Lượt kiểm tra này đã được dùng',
      );
    if (check.expiresAt.getTime() <= Date.now()) {
      throw new AppError(
        'CHECK_EXPIRED',
        'Lượt kiểm tra đã hết hạn, vui lòng kiểm tra lại',
      );
    }
    if (dto.action === 'vault' && !dto.webauthnToken) {
      throw new AppError(
        'WEBAUTHN_REQUIRED',
        'Cần xác thực Face ID hoặc PIN để gửi vào két',
      );
    }

    const { count } = await tx.transferCheck.updateMany({
      where: { id: check.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date(), decision: dto.action },
    });
    if (count !== 1)
      throw new AppError(
        'CHECK_ALREADY_USED',
        'Lượt kiểm tra này đã được dùng',
      );
    return check;
  }
}
