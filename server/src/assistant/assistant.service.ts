import { Injectable } from '@nestjs/common';
import { AiClientService } from '../ai-client/ai-client.service';
import { normalizeText } from '../common/categorize';
import { AppError } from '../common/app-error';
import {
  DAY_MS,
  dateVN,
  formatVnd,
  monthOfVN,
  previousMonth,
  toVNIso,
} from '../common/time';
import { CATEGORY_LABEL, InsightsService } from '../insights/insights.service';
import { PrismaService } from '../prisma/prisma.service';
import { ChatDto } from './dto/chat.dto';

const MAX_HISTORY = 6;
const MAX_RECENT = 20;

export type Subscription = { name: string; amount: number; dayOfMonth: number };

export type ChatContext = {
  today: string;
  balance: number;
  vaultBalance: number;
  monthlyBudget: number;
  thisMonth: {
    totalOut: number;
    totalIn: number;
    byCategory: { category: string; amount: number }[];
  };
  lastMonth: {
    totalOut: number;
    totalIn: number;
    byCategory: { category: string; amount: number }[];
  };
  subscriptions: Subscription[];
  recentTransactions: {
    date: string;
    type: string;
    amount: number;
    counterparty: string;
    category: string;
    note: string;
  }[];
};

@Injectable()
export class AssistantService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly insights: InsightsService,
    private readonly ai: AiClientService,
  ) {}

  async chat(userId: string, dto: ChatDto) {
    const context = await this.buildContext(userId, new Date());
    const history = (dto.history ?? []).slice(-MAX_HISTORY);
    const reply = await this.ai.chat(userId, {
      message: dto.message,
      history,
      context,
    });
    return reply !== null
      ? { reply, aiUsed: true }
      : { reply: fallbackReply(dto.message, context), aiUsed: false };
  }

  async buildContext(userId: string, now: Date): Promise<ChatContext> {
    const month = monthOfVN(now);
    const [user, cur, prev, recent, subscriptions] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { balance: true, vaultBalance: true, monthlyBudget: true },
      }),
      this.insights.totals(userId, month),
      this.insights.totals(userId, previousMonth(month)),
      this.prisma.transaction.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: MAX_RECENT,
      }),
      this.detectSubscriptions(userId, now),
    ]);
    if (!user) throw new AppError('UNAUTHORIZED', 'Bạn cần đăng nhập lại');

    const shape = (t: typeof cur) => ({
      totalOut: t.totalOut,
      totalIn: t.totalIn,
      byCategory: [...t.byCategory.entries()]
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount),
    });
    return {
      today: dateVN(now),
      balance: user.balance,
      vaultBalance: user.vaultBalance,
      monthlyBudget: user.monthlyBudget,
      thisMonth: shape(cur),
      lastMonth: shape(prev),
      subscriptions,
      recentTransactions: recent.map((t) => ({
        date: toVNIso(t.createdAt),
        type: t.type,
        amount: t.amount,
        counterparty: t.counterpartyName,
        category: t.category,
        note: t.note,
      })),
    };
  }

  /**
   * Khoản chi định kỳ: cùng tài khoản, có mặt ở ít nhất 2 trong 3 tháng gần nhất,
   * số tiền chênh không quá 10%. Bỏ qua chuyển khoản cá nhân và ăn uống.
   */
  async detectSubscriptions(
    userId: string,
    now: Date,
  ): Promise<Subscription[]> {
    const rows = await this.prisma.transaction.findMany({
      where: {
        userId,
        type: 'out',
        createdAt: { gte: new Date(now.getTime() - 95 * DAY_MS), lte: now },
        category: {
          in: ['entertainment', 'bills', 'health', 'shopping', 'other'],
        },
      },
      select: {
        counterpartyAccount: true,
        counterpartyName: true,
        amount: true,
        createdAt: true,
      },
    });
    const groups = new Map<string, typeof rows>();
    for (const r of rows) {
      const g = groups.get(r.counterpartyAccount) ?? [];
      g.push(r);
      groups.set(r.counterpartyAccount, g);
    }
    const subs: Subscription[] = [];
    for (const g of groups.values()) {
      const months = new Set(g.map((r) => monthOfVN(r.createdAt)));
      if (months.size < 2 || g.length > months.size + 1) continue; // nhiều lần/tháng thì không phải gói định kỳ
      const amounts = g.map((r) => r.amount);
      const min = Math.min(...amounts);
      const max = Math.max(...amounts);
      if (max > min * 1.1) continue;
      const latest = g.reduce((a, b) => (a.createdAt > b.createdAt ? a : b));
      subs.push({
        name: latest.counterpartyName,
        amount: latest.amount,
        dayOfMonth: Number(dateVN(latest.createdAt).slice(8, 10)),
      });
    }
    return subs.sort((a, b) => b.amount - a.amount);
  }
}

/** Câu trả lời dự phòng cho 5 loại câu hỏi mẫu, chỉ dùng số trong context. */
export function fallbackReply(message: string, c: ChatContext): string {
  const q = normalizeText(message);
  const label = (cat: string) => CATEGORY_LABEL[cat] ?? cat;

  const buy = q.match(/(\d+(?:[.,]\d+)?)\s*(trieu|tr|k|nghin|ngan)\b/);
  if (buy && /mua|lo|du|vuot|co nen/.test(q)) {
    const n = parseFloat(buy[1].replace(',', '.'));
    const price = Math.round(
      /trieu|tr/.test(buy[2]) ? n * 1_000_000 : n * 1_000,
    );
    if (c.monthlyBudget <= 0) {
      return `Bạn chưa đặt ngân sách tháng. Số dư ví hiện là ${formatVnd(c.balance)}.`;
    }
    const left = c.monthlyBudget - c.thisMonth.totalOut;
    return left >= price
      ? `Ngân sách tháng này còn ${formatVnd(left)}, đủ cho khoản ${formatVnd(price)}.`
      : `Ngân sách tháng này còn ${formatVnd(Math.max(left, 0))}, chưa đủ cho khoản ${formatVnd(price)}.`;
  }

  if (/con (tieu|chi|xai) duoc|con bao nhieu|ngan sach/.test(q)) {
    if (c.monthlyBudget <= 0)
      return `Bạn chưa đặt ngân sách tháng. Số dư ví hiện là ${formatVnd(c.balance)}.`;
    const left = c.monthlyBudget - c.thisMonth.totalOut;
    return left >= 0
      ? `Tháng này bạn đã chi ${formatVnd(c.thisMonth.totalOut)}, còn ${formatVnd(left)} trong ngân sách ${formatVnd(c.monthlyBudget)}.`
      : `Tháng này bạn đã chi ${formatVnd(c.thisMonth.totalOut)}, vượt ngân sách ${formatVnd(-left)}.`;
  }

  if (/thang truoc|so voi/.test(q)) {
    const a = c.thisMonth.totalOut;
    const b = c.lastMonth.totalOut;
    if (b === 0)
      return `Chưa có dữ liệu tháng trước. Tháng này bạn đã chi ${formatVnd(a)}.`;
    return `Tháng này bạn đã chi ${formatVnd(a)}, tháng trước ${formatVnd(b)}.`;
  }

  if (/dinh ky|dang ky|subscription|goi |hang thang/.test(q)) {
    if (!c.subscriptions.length) return 'Mình chưa thấy khoản chi định kỳ nào.';
    const list = c.subscriptions
      .map((s) => `${s.name} ${formatVnd(s.amount)} (ngày ${s.dayOfMonth})`)
      .join(', ');
    return `Các khoản chi định kỳ hằng tháng: ${list}.`;
  }

  if (/tien an|an uong|an ngoai|chi an/.test(q)) {
    const food = c.thisMonth.byCategory.find(
      (item) => item.category === 'food',
    );
    return food
      ? `Tháng này bạn đã chi ${formatVnd(food.amount)} cho ăn uống.`
      : 'Tháng này mình chưa thấy khoản chi ăn uống nào trong dữ liệu.';
  }

  if (/nhieu nhat|vao dau|cho gi/.test(q)) {
    const top = c.thisMonth.byCategory[0];
    if (!top) return 'Tháng này bạn chưa có khoản chi nào.';
    return `Tháng này bạn chi nhiều nhất cho ${label(top.category)}: ${formatVnd(top.amount)}.`;
  }

  return 'Trợ lý đang bận, bạn thử hỏi: "Tháng này còn tiêu được bao nhiêu?", "Chi nhiều nhất vào đâu?", "So với tháng trước thế nào?", "Có gói định kỳ nào?".';
}
