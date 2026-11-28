import { Injectable } from '@nestjs/common';
import { AiClientService } from '../ai-client/ai-client.service';
import type { MonthStats } from '../ai-client/ai-client.types';
import { AppError } from '../common/app-error';
import {
  formatVnd,
  monthOfVN,
  monthRangeVN,
  previousMonth,
} from '../common/time';
import { PrismaService } from '../prisma/prisma.service';

/** Tên nhóm chi tiêu để viết câu dự phòng. */
export const CATEGORY_LABEL: Record<string, string> = {
  food: 'ăn uống',
  shopping: 'mua sắm',
  bills: 'hoá đơn',
  transport: 'đi lại',
  family: 'gia đình',
  entertainment: 'giải trí',
  health: 'sức khoẻ',
  transfer: 'chuyển khoản',
  other: 'khác',
};

/** Phần trăm thay đổi, số nguyên; null khi kỳ trước bằng 0 (không chia cho 0). */
export function pctChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

type MonthTotals = {
  totalOut: number;
  totalIn: number;
  byCategory: Map<string, number>;
};

@Injectable()
export class InsightsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiClientService,
  ) {}

  async monthly(userId: string, month?: string) {
    const stats = await this.stats(userId, month ?? monthOfVN(new Date()));
    const ai =
      stats.totalOut || stats.totalIn
        ? await this.ai.summarizeMonth(userId, stats)
        : null;
    return {
      summary: ai ?? fallbackSummary(stats),
      stats,
      aiUsed: ai !== null,
    };
  }

  /** Số liệu tháng do backend tự tính; AI chỉ diễn giải. */
  async stats(userId: string, month: string): Promise<MonthStats> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { monthlyBudget: true },
    });
    if (!user) throw new AppError('UNAUTHORIZED', 'Bạn cần đăng nhập lại');

    const [cur, prev] = await Promise.all([
      this.totals(userId, month),
      this.totals(userId, previousMonth(month)),
    ]);
    const byCategory = [...cur.byCategory.entries()]
      .map(([category, amount]) => ({
        category,
        amount,
        changePct: pctChange(amount, prev.byCategory.get(category) ?? 0),
      }))
      .sort((a, b) => b.amount - a.amount);

    return {
      month,
      totalOut: cur.totalOut,
      totalIn: cur.totalIn,
      monthlyBudget: user.monthlyBudget,
      budgetRemaining:
        user.monthlyBudget > 0 ? user.monthlyBudget - cur.totalOut : null,
      byCategory,
      changeVsLastMonth: pctChange(cur.totalOut, prev.totalOut),
    };
  }

  /** Ngân sách tháng và chi tiêu tới nay: lấy từ số liệu backend đã tính. */
  async budget(userId: string, month?: string) {
    const s = await this.stats(userId, month ?? monthOfVN(new Date()));
    return {
      month: s.month,
      monthlyBudget: s.monthlyBudget,
      totalOut: s.totalOut,
      budgetRemaining: s.budgetRemaining,
      byCategory: s.byCategory,
    };
  }

  /** Đặt ngân sách tháng. 0 = bỏ ngân sách. */
  async setBudget(userId: string, monthlyBudget: number) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { monthlyBudget },
      select: { monthlyBudget: true },
    });
    return { monthlyBudget: user.monthlyBudget };
  }

  async totals(userId: string, month: string): Promise<MonthTotals> {
    const range = monthRangeVN(month);
    const [out, inc] = await Promise.all([
      this.prisma.transaction.groupBy({
        by: ['category'],
        where: { userId, type: 'out', createdAt: range },
        _sum: { amount: true },
      }),
      this.prisma.transaction.aggregate({
        where: { userId, type: 'in', createdAt: range },
        _sum: { amount: true },
      }),
    ]);
    const byCategory = new Map(
      out.map((r) => [r.category as string, r._sum.amount ?? 0]),
    );
    return {
      totalOut: [...byCategory.values()].reduce((s, v) => s + v, 0),
      totalIn: inc._sum.amount ?? 0,
      byCategory,
    };
  }
}

/** Câu tổng kết ghép từ số liệu khi AI lỗi. Chỉ dùng số trong `stats`. */
export function fallbackSummary(s: MonthStats): string {
  if (s.totalOut === 0 && s.totalIn === 0) {
    return `Tháng ${s.month} chưa có giao dịch nào.`;
  }
  const parts = [`Tháng ${s.month} bạn đã chi ${formatVnd(s.totalOut)}.`];
  if (s.changeVsLastMonth !== null) {
    parts.push(
      s.changeVsLastMonth >= 0
        ? `Nhiều hơn tháng trước ${s.changeVsLastMonth}%.`
        : `Ít hơn tháng trước ${Math.abs(s.changeVsLastMonth)}%.`,
    );
  }
  const top = s.byCategory[0];
  if (top) {
    parts.push(
      `Chi nhiều nhất cho ${CATEGORY_LABEL[top.category] ?? top.category}: ${formatVnd(top.amount)}.`,
    );
  }
  if (s.monthlyBudget > 0 && s.budgetRemaining !== null) {
    parts.push(
      s.budgetRemaining >= 0
        ? `Bạn còn ${formatVnd(s.budgetRemaining)} trong ngân sách tháng.`
        : `Bạn đã vượt ngân sách ${formatVnd(-s.budgetRemaining)}.`,
    );
  }
  return parts.slice(0, 4).join(' ');
}
