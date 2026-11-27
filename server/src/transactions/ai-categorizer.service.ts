import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Category } from '@prisma/client';
import { AiClientService } from '../ai-client/ai-client.service';
import { matchRule, normalizeText } from '../common/categorize';
import { TtlCache } from '../common/ttl-cache';
import { PrismaService } from '../prisma/prisma.service';

/** Số giao dịch mỗi lần gọi AI. Lô 5 vừa với khoanda-classify (Ollama, chỉ nhận lô ≤ 5) khi Gemini lỗi. */
export const AI_BATCH_SIZE = 5;
/** Kết quả theo (người nhận, nội dung) dùng chung cho mọi người dùng trong ngần này. */
const CACHE_TTL_MS = 24 * 3600_000;
const CATEGORIES = new Set<string>(Object.values(Category));

type Row = {
  id: string;
  counterpartyName: string;
  note: string;
  amount: number;
};

/**
 * Phân loại lại bằng AI những giao dịch mà luật từ khoá không bắt được.
 *
 * Luồng: lúc tạo giao dịch vẫn gán ngay theo luật (`categorySource = rule`, không luật nào khớp
 * thì tạm là `transfer`) để không bắt người dùng chờ. Sau khi lưu xong, gọi `enqueue` → chạy nền:
 * gom các cặp (người nhận, nội dung) chưa có trong cache, gửi AI theo lô `AI_BATCH_SIZE` với id
 * ngắn "1", "2"…, rồi cập nhật `categorySource = ai`.
 *
 * - Chỉ ghi đè giao dịch còn `categorySource = rule`: người dùng đã tự sửa thì giữ nguyên.
 * - Các lượt chạy nối đuôi nhau (một hàng đợi): nhiều phiên dùng thử cùng lúc không dồn lượt gọi
 *   lên Gemini, tránh ăn hết quota của luồng giải thích rủi ro.
 * - AI lỗi hoặc tắt: giữ nguyên nhóm theo luật, không thử lại.
 */
@Injectable()
export class AiCategorizerService implements OnModuleDestroy {
  private readonly logger = new Logger(AiCategorizerService.name);
  private readonly cache = new TtlCache<Category>(CACHE_TTL_MS, 5000);
  private queue: Promise<void> = Promise.resolve();
  private closing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiClientService,
  ) {}

  /** Đưa vào hàng đợi; không chờ, không ném lỗi. `txIds` bỏ trống = mọi giao dịch của user. */
  enqueue(userId: string, txIds?: string[]): void {
    if (!this.ai.enabled || this.closing) return;
    if (txIds && txIds.length === 0) return;
    this.queue = this.queue
      .then(async () => {
        await this.run(userId, txIds);
      })
      .catch((err: Error) =>
        this.logger.warn(`Phân loại AI lỗi: ${err.name}: ${err.message}`),
      );
  }

  //Xoá cache kết quả (dùng trong test). //
  clearCache(): void {
    this.cache.clear();
  }

  //Chờ hàng đợi chạy hết (dùng trong test và khi tắt app).//
  idle(): Promise<void> {
    return this.queue;
  }

  async onModuleDestroy() {
    this.closing = true;
    await this.queue;
  }

  //Trả số giao dịch đã cập nhật. //
  async run(userId: string, txIds?: string[]): Promise<number> {
    const rows: Row[] = await this.prisma.transaction.findMany({
      where: {
        userId,
        type: 'out',
        categorySource: 'rule',
        ...(txIds ? { id: { in: txIds } } : {}),
      },
      select: { id: true, counterpartyName: true, note: true, amount: true },
    });
    const pending = rows.filter((r) => !matchRule(r.counterpartyName, r.note));
    if (pending.length === 0) return 0;

    // Gom theo (người nhận, nội dung): dữ liệu thật và dữ liệu mẫu lặp lại rất nhiều
    const groups = new Map<string, Row[]>();
    for (const r of pending) {
      const key = keyOf(r);
      const list = groups.get(key);
      if (list) list.push(r);
      else groups.set(key, [r]);
    }

    const result = new Map<string, Category>();
    const toAsk: string[] = [];
    for (const key of groups.keys()) {
      const hit = this.cache.get(key);
      if (hit) result.set(key, hit);
      else toAsk.push(key);
    }

    for (let i = 0; i < toAsk.length && !this.closing; i += AI_BATCH_SIZE) {
      const keys = toAsk.slice(i, i + AI_BATCH_SIZE);
      const out = await this.ai.classify(userId, {
        transactions: keys.map((key, j) => {
          const r = groups.get(key)![0];
          return {
            id: String(j + 1),
            counterparty: r.counterpartyName,
            note: r.note,
            amount: r.amount,
          };
        }),
      });
      if (!out) break; // Nếu AI lỗi: dừng, các lô sau cũng sẽ lỗi
      for (const item of out.results) {
        const key = keys[Number(item.id) - 1];
        // confidence 0 = AI bỏ sót dòng này (xem ai-service/app/services/classify.py) => Dùng luật của BE
        if (!key || !CATEGORIES.has(item.category) || !(item.confidence > 0))
          continue;
        const category = item.category as Category;
        this.cache.set(key, category);
        result.set(key, category);
      }
    }

    let updated = 0;
    for (const [key, category] of result) {
      const { count } = await this.prisma.transaction.updateMany({
        where: {
          id: { in: groups.get(key)!.map((r) => r.id) },
          userId,
          categorySource: 'rule', // người dùng vừa tự sửa thì không ghi đè
        },
        data: { category, categorySource: 'ai' },
      });
      updated += count;
    }
    return updated;
  }
}

function keyOf(r: Row): string {
  return `${normalizeText(r.counterpartyName).trim()}|${normalizeText(r.note).trim()}`;
}
