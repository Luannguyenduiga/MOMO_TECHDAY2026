import { Injectable } from '@nestjs/common';
import { AiClientService } from '../ai-client/ai-client.service';
import type { ExtractKind } from '../ai-client/ai-client.types';
import { fallbackExplanation } from '../ai-client/fallback';
import { AppError } from '../common/app-error';
import { RiskService } from '../risk/risk.service';
import { ALLOWED_IMAGE_TYPES, QuickCheckDto } from './dto/quick-check.dto';
import { fetchPageText } from './safe-fetch';

type Image = { buffer: Buffer; mimetype: string; size: number };

@Injectable()
export class QuickCheckService {
  constructor(
    private readonly risk: RiskService,
    private readonly ai: AiClientService,
  ) {}

  /**
   * Luật trên chữ (OCR, text, trang web) → AI đọc ảnh/chữ → luật lần nữa trên phần AI đọc được
   * → AI giải thích. Ảnh chỉ nằm trong bộ nhớ của request này, không ghi đĩa, không cache.
   */
  async check(userId: string, dto: QuickCheckDto, image?: Image) {
    if (image && !ALLOWED_IMAGE_TYPES.includes(image.mimetype)) {
      throw new AppError(
        'UNSUPPORTED_MEDIA',
        'Chỉ nhận ảnh PNG, JPEG hoặc WebP',
      );
    }
    const url = dto.url?.trim() || undefined;
    if (!image && !url && !dto.text?.trim()) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Cần gửi ảnh, đường link hoặc nội dung',
      );
    }

    const pageText = url ? await fetchPageText(url) : null;
    const text = [dto.text, dto.ocrText, pageText]
      .filter(Boolean)
      .join('\n')
      .trim();
    const kind: ExtractKind = dto.kind ?? (url ? 'payment_page' : 'invitation');

    const extracted = await this.ai.extract({
      kind,
      ...(image ? { imageBase64: image.buffer.toString('base64') } : {}),
      ...(url ? { url } : {}),
      ...(text ? { text } : {}),
    });

    // Gộp thêm phần AI đọc được (lời hứa, dấu hiệu, người nhận) để luật bắt được
    const extractedText = extracted
      ? [
          extracted.recipient,
          extracted.merchantName,
          ...asStrings(extracted.claims),
          ...asStrings(extracted.redFlags),
        ]
          .filter((s): s is string => typeof s === 'string')
          .join('\n')
      : '';
    const domain =
      typeof extracted?.domain === 'string' ? extracted.domain : undefined;
    const assessment = await this.risk.assessContent(
      [text, extractedText].filter(Boolean).join('\n'),
      url ?? domain,
    );

    const ai = assessment.reasons.length
      ? await this.ai.explainRisk(userId, {
          riskScore: assessment.riskScore,
          level: assessment.level,
          reasons: assessment.reasons,
          transfer: {
            amount:
              typeof extracted?.amount === 'number' ? extracted.amount : null,
            note: text.slice(0, 500) || null,
            sourceUrl: url ?? null,
          },
        })
      : null;

    return {
      extracted: extracted ?? null,
      riskScore: assessment.riskScore,
      level: assessment.level,
      reasons: assessment.reasons,
      explanation:
        ai?.explanation ??
        fallbackExplanation(assessment.level, assessment.reasons),
      ...(ai?.scamMatch ? { scamMatch: ai.scamMatch } : {}),
      unlockAfterSeconds: 0,
      // true khi có ít nhất một bước AI chạy được
      aiUsed: ai !== null || extracted !== null,
    };
  }
}

function asStrings(v: unknown): string[] {
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === 'string')
    : [];
}
