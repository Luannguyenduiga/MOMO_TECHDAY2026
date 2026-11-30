import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { cacheKey, TtlCache } from '../common/ttl-cache';
import {
  ChatInput,
  ClassifyInput,
  ClassifyOutput,
  ExplainRiskInput,
  ExplainRiskOutput,
  ExtractInput,
  ExtractOutput,
  MonthStats,
  ScamMatch,
} from './ai-client.types';

/** Backend cắt mọi lời gọi AI ở 4 giây (docs_server/API.md). */
export const AI_TIMEOUT_MS = 4000;
/** classify chạy nền, không chặn người dùng: chờ đủ cho Gemini (3,6 s) + Ollama (10 s) bên AI service. */
export const AI_CLASSIFY_TIMEOUT_MS = 15_000;
const CACHE_TTL_MS = 10 * 60_000;

/**
 * Gọi AI service nội bộ. Mọi lỗi (chưa cấu hình, mất kết nối, quá 4 giây, HTTP lỗi,
 * JSON sai dạng) đều trả `null`: bên gọi dùng nội dung dự phòng và đặt `aiUsed: false`.
 * Không retry, để không vượt quá 4 giây (riêng classify chạy nền: AI_CLASSIFY_TIMEOUT_MS).
 */
@Injectable()
export class AiClientService {
  private readonly logger = new Logger(AiClientService.name);
  private readonly cache = new TtlCache<unknown>(CACHE_TTL_MS);
  private readonly baseUrl: string;
  private readonly key: string;

  constructor(config: ConfigService) {
    this.baseUrl = (config.get<string>('AI_SERVICE_URL') ?? '').replace(
      /\/+$/,
      '',
    );
    this.key = config.get<string>('AI_INTERNAL_KEY') ?? '';
  }

  get enabled(): boolean {
    return Boolean(this.baseUrl && this.key);
  }

  async explainRisk(
    userId: string,
    input: ExplainRiskInput,
  ): Promise<ExplainRiskOutput | null> {
    return this.cached(userId, '/v1/explain-risk', input, (r) => {
      const o = r as Partial<ExplainRiskOutput>;
      if (typeof o?.explanation !== 'string' || !o.explanation.trim())
        return null;
      return {
        explanation: o.explanation.trim(),
        scamMatch: isScamMatch(o.scamMatch) ? o.scamMatch : undefined,
      };
    });
  }

  /** Ảnh không được cache: không giữ ảnh của người dùng trong bộ nhớ lâu hơn một request. */
  async extract(input: ExtractInput): Promise<ExtractOutput | null> {
    const r = await this.post('/v1/extract', input);
    const o = r as Partial<ExtractOutput> | null;
    return o && o.kind === input.kind ? (o as ExtractOutput) : null;
  }

  async classify(
    userId: string,
    input: ClassifyInput,
  ): Promise<ClassifyOutput | null> {
    return this.cached(
      userId,
      '/v1/classify',
      input,
      (r) => {
        const o = r as Partial<ClassifyOutput>;
        return Array.isArray(o?.results) ? (o as ClassifyOutput) : null;
      },
      AI_CLASSIFY_TIMEOUT_MS,
    );
  }

  /** Khoá cache gồm cả số liệu: số liệu đổi thì không dùng lại bản tổng kết cũ. */
  async summarizeMonth(
    userId: string,
    stats: MonthStats,
  ): Promise<string | null> {
    return this.cached(userId, '/v1/summarize-month', { stats }, (r) => {
      const s = (r as { summary?: unknown })?.summary;
      return typeof s === 'string' && s.trim() ? s.trim() : null;
    });
  }

  /** Khoá cache gồm câu hỏi, lịch sử và số liệu: số dư hay giao dịch đổi thì không dùng lại câu trả lời cũ. */
  async chat(userId: string, input: ChatInput): Promise<string | null> {
    return this.cached(userId, '/v1/chat', input, (r) => {
      const reply = (r as { reply?: unknown })?.reply;
      return typeof reply === 'string' && reply.trim() ? reply.trim() : null;
    });
  }

  // ---------- nội bộ ----------

  private async cached<T>(
    userId: string,
    path: string,
    body: unknown,
    parse: (raw: unknown) => T | null,
    timeoutMs = AI_TIMEOUT_MS,
  ): Promise<T | null> {
    const key = cacheKey(userId, path, body);
    const hit = this.cache.get(key) as T | undefined;
    if (hit !== undefined) return hit;

    const raw = await this.post(path, body, timeoutMs);
    const value = raw === null ? null : parse(raw);
    if (value !== null) this.cache.set(key, value);
    else if (raw !== null) this.logger.warn(`AI ${path}: sai định dạng`);
    return value;
  }

  /** Gửi POST, trả JSON hoặc null. Chỉ log tên lỗi, không log nội dung gửi đi. */
  protected async post(
    path: string,
    body: unknown,
    timeoutMs = AI_TIMEOUT_MS,
  ): Promise<unknown> {
    if (!this.enabled) return null;
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Key': this.key,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        this.logger.warn(`AI ${path}: HTTP ${res.status}`);
        return null;
      }
      return (await res.json()) as unknown;
    } catch (err) {
      this.logger.warn(`AI ${path}: ${(err as Error).name}`);
      return null;
    }
  }
}

function isScamMatch(v: unknown): v is ScamMatch {
  const o = v as Partial<ScamMatch> | null;
  return (
    !!o &&
    typeof o.id === 'string' &&
    typeof o.title === 'string' &&
    typeof o.source === 'string'
  );
}
