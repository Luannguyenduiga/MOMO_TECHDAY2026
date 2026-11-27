import { Injectable } from '@nestjs/common';
import { AiClientService } from '../ai-client/ai-client.service';
import { fallbackExplanation } from '../ai-client/fallback';
import { AppError } from '../common/app-error';
import { linkReasons } from '../risk/risk.rules';
import { RiskService } from '../risk/risk.service';
import { LinkInspector, normalizeUrl } from './link-inspector';

/**
 * POST /link-check: chỉ chạy khi người dùng tự bấm "Kiểm tra link" (mở link lừa đảo có thể báo
 * cho kẻ gian biết nạn nhân đã bấm, nên không tự mở trong luồng chuyển tiền).
 *
 * Lần theo link → luật trên đường đi + trang cuối → AI đọc trang cuối (trang này là gì, mạo danh
 * ai, dấu hiệu) → luật lần nữa trên phần AI đọc được → AI giải thích.
 * Mức rủi ro luôn do luật quyết định; AI chỉ mô tả và giải thích.
 */
@Injectable()
export class LinkCheckService {
  constructor(
    private readonly inspector: LinkInspector,
    private readonly risk: RiskService,
    private readonly ai: AiClientService,
  ) {}

  async check(userId: string, rawUrl: string) {
    try {
      normalizeUrl(rawUrl);
    } catch {
      throw new AppError('VALIDATION_ERROR', 'Đường link không hợp lệ');
    }
    const info = await this.inspector.inspect(rawUrl);
    const finalHost = hostname(info.finalUrl);

    // AI chỉ đọc khi có chữ của trang cuối (không cho AI đoán từ mỗi tên miền)
    const pageText = [
      `Đường đi của link: ${info.hops.map((h) => h.url).join(' → ') || info.url}`,
      `Tên miền cuối: ${finalHost}`,
      info.title ? `Tiêu đề trang: ${info.title}` : null,
      info.asksPassword ? 'Trang có ô nhập mật khẩu.' : null,
      info.asksOtpOrCard ? 'Trang có ô nhập OTP / mã PIN / số thẻ.' : null,
      '',
      info.text,
    ]
      .filter((x) => x !== null)
      .join('\n');
    const extracted = info.text
      ? await this.ai.extract({
          kind: 'payment_page',
          url: info.finalUrl,
          text: pageText,
        })
      : null;

    const extractedText = extracted
      ? [
          extracted.merchantName,
          extracted.summary,
          ...asStrings(extracted.redFlags),
        ]
          .filter((s): s is string => typeof s === 'string')
          .join('\n')
      : '';
    const assessment = await this.risk.assessContent(
      [info.title, info.text, extractedText].filter(Boolean).join('\n'),
      undefined, // tên miền đã chấm trong linkReasons (cả các bước trung gian)
      linkReasons(info),
    );

    const summary =
      typeof extracted?.summary === 'string' && extracted.summary.trim()
        ? extracted.summary.trim()
        : null;
    const ai = assessment.reasons.length
      ? await this.ai.explainRisk(userId, {
          riskScore: assessment.riskScore,
          level: assessment.level,
          reasons: assessment.reasons,
          transfer: {
            amount: null,
            note: summary ?? info.title ?? null,
            sourceUrl: info.finalUrl,
          },
        })
      : null;

    return {
      url: info.url,
      finalUrl: info.finalUrl,
      host: finalHost,
      ips: info.ips,
      hops: info.hops,
      reachable: info.reachable,
      ...(info.error ? { error: info.error } : {}),
      status: info.status ?? null,
      isApk: info.isApk,
      title: info.title,
      summary,
      extracted: extracted ?? null,
      riskScore: assessment.riskScore,
      level: assessment.level,
      reasons: assessment.reasons,
      explanation:
        ai?.explanation ??
        (assessment.reasons.length
          ? fallbackExplanation(assessment.level, assessment.reasons)
          : info.reachable
            ? 'Chưa thấy dấu hiệu bất thường ở đường link này. Bạn vẫn nên cẩn thận khi nhập thông tin cá nhân.'
            : 'Không mở được đường link này nên chưa kiểm tra được nội dung trang.'),
      ...(ai?.scamMatch ? { scamMatch: ai.scamMatch } : {}),
      aiUsed: ai !== null || extracted !== null,
    };
  }
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function asStrings(v: unknown): string[] {
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === 'string')
    : [];
}
