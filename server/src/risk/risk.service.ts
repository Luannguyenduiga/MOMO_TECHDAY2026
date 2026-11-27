import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error';
import { DAY_MS, monthOfVN, monthRangeVN } from '../common/time';
import { PrismaService } from '../prisma/prisma.service';
import { countReporters } from '../reports/report-count';
import {
  assessContent,
  assessTransfer,
  ODD_HOUR_END,
  RiskAssessment,
  RiskContext,
  TransferInput,
} from './risk.rules';

const VN_OFFSET_HOURS = 7;

@Injectable()
export class RiskService {
  constructor(private readonly prisma: PrismaService) {}

  async assessTransfer(
    userId: string,
    input: TransferInput,
    now = new Date(),
  ): Promise<RiskAssessment> {
    return assessTransfer(input, await this.buildContext(userId, input, now));
  }

  /** Chấm nội dung /quick-check; đếm báo cáo cho các số tài khoản tìm thấy trong nội dung. */
  async assessContent(
    text: string,
    url?: string,
    extraReasons?: RiskAssessment['reasons'],
    hasLink?: boolean,
  ): Promise<RiskAssessment> {
    const accounts = [...new Set(text.match(/\b\d{9,14}\b/g) ?? [])].slice(
      0,
      5,
    );
    const reportedAccounts = await Promise.all(
      accounts.map(async (account) => ({
        account,
        count: await countReporters(this.prisma, account),
      })),
    );
    return assessContent({
      text,
      url,
      reportedAccounts,
      extraReasons,
      hasLink,
    });
  }

  async buildContext(
    userId: string,
    input: TransferInput,
    now: Date,
  ): Promise<RiskContext> {
    const since90 = new Date(now.getTime() - 90 * DAY_MS);
    const since24h = new Date(now.getTime() - DAY_MS);
    const account = input.recipient.account;

    const [
      user,
      priorCount,
      recent,
      strangers,
      oddHour,
      monthOut,
      reportCount,
    ] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { monthlyBudget: true },
      }),
      this.prisma.transaction.count({
        where: { userId, type: 'out', counterpartyAccount: account },
      }),
      this.prisma.transaction.findMany({
        where: {
          userId,
          type: 'out',
          counterpartyAccount: account,
          createdAt: { gte: since24h, lte: now },
        },
        orderBy: { createdAt: 'asc' },
        select: { amount: true, createdAt: true },
      }),
      // "Người lạ": chuyển khoản cá nhân (nhóm transfer), không tính gia đình, cửa hàng
      this.prisma.transaction.findMany({
        where: {
          userId,
          type: 'out',
          category: 'transfer',
          createdAt: { gte: since90, lte: now },
        },
        select: { amount: true },
      }),
      this.countOddHourTransfers(userId, since90, now),
      this.prisma.transaction.aggregate({
        where: {
          userId,
          type: 'out',
          createdAt: { gte: monthRangeVN(monthOfVN(now)).gte, lte: now },
        },
        _sum: { amount: true },
      }),
      countReporters(this.prisma, account),
    ]);

    if (!user) throw new AppError('UNAUTHORIZED', 'Bạn cần đăng nhập lại');

    return {
      now,
      priorTransfersToRecipient: priorCount,
      recentToRecipient: recent.map((r) => ({
        amount: r.amount,
        at: r.createdAt,
      })),
      strangerAmounts90d: strangers.map((s) => s.amount),
      oddHourTransfers90d: oddHour,
      reportCount,
      monthlyBudget: user.monthlyBudget,
      monthOutSoFar: monthOut._sum.amount ?? 0,
    };
  }

  /** Số lần chuyển ra trong khung 0h–5h giờ VN, 90 ngày gần nhất. */
  private async countOddHourTransfers(
    userId: string,
    since: Date,
    now: Date,
  ): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*)::bigint AS n FROM "Transaction"
      WHERE "userId" = ${userId} AND "type" = 'out'
        AND "createdAt" >= ${since} AND "createdAt" <= ${now}
        AND EXTRACT(HOUR FROM "createdAt" + make_interval(hours => ${VN_OFFSET_HOURS}::int)) < ${ODD_HOUR_END}`;
    return Number(rows[0]?.n ?? 0);
  }
}
