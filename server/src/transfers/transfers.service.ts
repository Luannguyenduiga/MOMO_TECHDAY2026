import { Injectable, Logger } from '@nestjs/common';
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
import { LinkCheckService } from '../link-check/link-check.service';
import { PrismaService } from '../prisma/prisma.service';
import type { RiskLevel } from '../ai-client/ai-client.types';
import { unlockAfter } from '../risk/risk.rules';
import { RiskService } from '../risk/risk.service';
import { AiCategorizerService } from '../transactions/ai-categorizer.service';
import { resolveCategory } from '../transactions/category';
import { createVaultItem, moveWalletToVault } from '../vault/vault.service';
import { TransferActionDto, TransferCheckDto } from './dto/transfer.dto';

export const CHECK_TTL_MS = 10 * 60_000;
/** Nhắc lại sau khi chuyển khoản rủi ro cao; demo có thể đặt 60 qua biến môi trường. */
const DEFAULT_FOLLOWUP_SECONDS = 15 * 60;

const LEVEL_RANK: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2 };
/** Mức rủi ro nặng hơn giữa hai nguồn (chuyển khoản vs soi link). */
const worstLevel = (a: RiskLevel, b: RiskLevel): RiskLevel =>
  LEVEL_RANK[a] >= LEVEL_RANK[b] ? a : b;

type CheckPayload = {
  recipient: Party;
  amount: number;
  note: string;
  sourceUrl?: string;
};

@Injectable()
export class TransfersService {
  private readonly logger = new Logger(TransfersService.name);
  private readonly followupSeconds: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly risk: RiskService,
    private readonly ai: AiClientService,
    private readonly tokens: ActionTokenService,
    private readonly categorizer: AiCategorizerService,
    private readonly linkCheck: LinkCheckService,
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

    // Người dùng tự dán link để kiểm tra → soi link đầy đủ (mở link, redirect, APK, AI đọc trang).
    // Không có link thì không tự mở gì (mở link lừa có thể báo cho kẻ gian biết nạn nhân đã bấm).
    const link = payload.sourceUrl
      ? await this.inspectLink(userId, payload.sourceUrl)
      : null;

    // Mức rủi ro tổng = nặng hơn giữa chuyển khoản và link
    const level = link
      ? worstLevel(assessment.level, link.level)
      : assessment.level;
    const riskScore = Math.max(assessment.riskScore, link?.riskScore ?? 0);
    const unlockAfterSeconds = unlockAfter(level);

    // Rủi ro chuyển khoản thấp thì không gọi AI cho phần này; link có giải thích riêng
    const ai =
      assessment.level !== 'low'
        ? await this.ai.explainRisk(userId, {
            riskScore: assessment.riskScore,
            level: assessment.level,
            reasons: assessment.reasons,
            transfer: payload,
          })
        : null;

    // Link nặng hơn phần chuyển khoản thì ưu tiên giải thích của link
    const linkWorse = link
      ? LEVEL_RANK[link.level] > LEVEL_RANK[assessment.level]
      : false;
    const explanation =
      (linkWorse ? link?.explanation : null) ??
      ai?.explanation ??
      fallbackExplanation(assessment.level, assessment.reasons);
    const scamMatch = (linkWorse ? link?.scamMatch : null) ?? ai?.scamMatch;
    const aiUsed = ai !== null || (link?.aiUsed ?? false);

    const check = await this.prisma.transferCheck.create({
      data: {
        userId,
        payload,
        riskScore,
        level,
        reasons: assessment.reasons,
        explanation,
        scamMatch,
        aiUsed,
        expiresAt: new Date(Date.now() + CHECK_TTL_MS),
      },
    });

    return {
      checkId: check.id,
      riskScore,
      level,
      reasons: assessment.reasons,
      explanation,
      ...(scamMatch ? { scamMatch } : {}),
      ...(link ? { linkCheck: link } : {}),
      unlockAfterSeconds,
      aiUsed,
    };
  }

  /** Soi link người dùng dán kèm; lỗi thì bỏ qua để không chặn luồng chuyển tiền. */
  private async inspectLink(userId: string, url: string) {
    try {
      const r = await this.linkCheck.check(userId, url);
      return {
        level: r.level,
        riskScore: r.riskScore,
        host: r.host,
        finalUrl: r.finalUrl,
        isApk: r.isApk,
        reachable: r.reachable,
        summary: r.summary,
        explanation: r.explanation,
        reasons: r.reasons,
        aiUsed: r.aiUsed,
        ...(r.scamMatch ? { scamMatch: r.scamMatch } : {}),
      };
    } catch (err) {
      this.logger.warn(`Soi link lỗi, bỏ qua: ${String(err)}`);
      return null;
    }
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
