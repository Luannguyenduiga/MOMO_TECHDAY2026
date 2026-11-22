import { normalizeText } from '../common/categorize';
import { formatVnd, hourVN } from '../common/time';
import type { RiskLevel, RiskReason } from '../ai-client/ai-client.types';
import { isSuspiciousDomain } from './suspicious-domains';

/**
 * Luật chấm rủi ro – hàm thuần, không gọi DB, để test từng luật.
 * Điểm luôn do backend tính, không lấy từ AI (server/README.md "Chấm rủi ro").
 */

export const RISK_WEIGHTS = {
  NEW_RECIPIENT: 15,
  AMOUNT_UNUSUAL: 25,
  ESCALATING_TRANSFERS: 35,
  REPORTED_RECIPIENT: 30,
  SUSPICIOUS_NOTE: 15,
  SUSPICIOUS_LINK: 55,
  ODD_HOUR: 10,
  OVER_BUDGET: 5,
  // Dùng cho /quick-check (nội dung ảnh, tin nhắn, trang web)
  HIGH_RETURN_CLAIM: 45,
  TASK_KEYWORDS: 35,
  DEPOSIT_REQUEST: 15,
} as const;

export type RiskCode = keyof typeof RISK_WEIGHTS;

/** Số lần chuyển trước đó cho cùng người nhận để coi là "người quen". */
export const KNOWN_RECIPIENT_MIN_TRANSFERS = 3;
export const UNUSUAL_MULTIPLIER = 3;
export const ESCALATION_MIN_COUNT = 3;
/** Giờ bất thường: từ 0:00 đến trước 5:00 giờ VN. */
export const ODD_HOUR_END = 5;
/** Trong 90 ngày đã chuyển giờ khuya từ ngần này lần trở lên thì coi là thói quen. */
export const ODD_HOUR_HABIT_MIN = 2;

export const SUSPICIOUS_KEYWORDS = [
  'nhiem vu',
  'hoa hong',
  'dau tu',
  'coc',
  'nap tien',
  'loi nhuan',
  'rut tien',
  'kich hoat',
  'giai ngan',
  'tam giu',
  'phi rut',
  'nang cap vip',
];

export type TransferInput = {
  recipient: { account: string; bank: string; name: string };
  amount: number;
  note?: string;
  sourceUrl?: string;
};

/** Dữ liệu lịch sử backend đã truy vấn sẵn. */
export type RiskContext = {
  now: Date;
  /** Tổng số lần đã chuyển cho tài khoản này (mọi thời điểm). */
  priorTransfersToRecipient: number;
  /** Các lần chuyển cho tài khoản này trong 24 giờ qua, cũ → mới. */
  recentToRecipient: { amount: number; at: Date }[];
  /** Số tiền các lần chuyển cho người lạ (nhóm "transfer") trong 90 ngày. */
  strangerAmounts90d: number[];
  /** Số lần chuyển từ 0h–5h trong 90 ngày. */
  oddHourTransfers90d: number;
  /** Số người đã báo cáo tài khoản nhận. */
  reportCount: number;
  monthlyBudget: number;
  /** Tổng chi tháng này trước lần chuyển này. */
  monthOutSoFar: number;
};

export type RiskAssessment = {
  riskScore: number;
  level: RiskLevel;
  reasons: (RiskReason & { code: RiskCode })[];
  unlockAfterSeconds: number;
};

export function levelOf(score: number): RiskLevel {
  if (score >= 70) return 'high';
  if (score >= 40) return 'medium';
  return 'low';
}

export function unlockAfter(level: RiskLevel): number {
  return level === 'high' ? 5 : 0;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Từ khoá đáng ngờ có trong nội dung (đã bỏ dấu, chữ thường). */
export function findKeywords(text: string | undefined): string[] {
  if (!text) return [];
  const t = ` ${normalizeText(text).replace(/\s+/g, ' ')} `;
  return SUSPICIOUS_KEYWORDS.filter((k) =>
    new RegExp(`(^|[^a-z])${k}([^a-z]|$)`).test(t),
  );
}

/** Chuỗi tăng dần dài nhất kết thúc ở lần chuyển hiện tại. */
function escalatingChain(previous: number[], current: number): number[] {
  const chain = [current];
  for (let i = previous.length - 1; i >= 0; i--) {
    if (previous[i] < chain[0]) chain.unshift(previous[i]);
    else break;
  }
  return chain;
}

export function assessTransfer(
  input: TransferInput,
  ctx: RiskContext,
): RiskAssessment {
  const reasons: RiskAssessment['reasons'] = [];
  const add = (code: RiskCode, message: string, evidence?: string) =>
    reasons.push({ code, message, ...(evidence ? { evidence } : {}) });

  const isNew = ctx.priorTransfersToRecipient === 0;
  const isKnown =
    ctx.priorTransfersToRecipient >= KNOWN_RECIPIENT_MIN_TRANSFERS;

  if (isNew) add('NEW_RECIPIENT', 'Lần đầu bạn chuyển cho tài khoản này');

  const chain = escalatingChain(
    ctx.recentToRecipient.map((t) => t.amount),
    input.amount,
  );
  if (chain.length >= ESCALATION_MIN_COUNT) {
    add(
      'ESCALATING_TRANSFERS',
      `Lần thứ ${ctx.recentToRecipient.length + 1} trong 24 giờ cho cùng người nhận, mỗi lần nhiều hơn`,
      chain.map(formatVnd).join(' → '),
    );
  }

  // Người quen (đã chuyển nhiều lần) thì không so với mức chuyển cho người lạ
  const med = median(ctx.strangerAmounts90d);
  if (!isKnown && med !== null && med > 0) {
    const ratio = input.amount / med;
    if (ratio > UNUSUAL_MULTIPLIER) {
      add(
        'AMOUNT_UNUSUAL',
        `Lớn gấp ${Math.round(ratio)} lần mức bạn thường chuyển cho người lạ`,
        `Bạn thường chuyển khoảng ${formatVnd(med)} cho người lạ`,
      );
    }
  }

  if (ctx.reportCount > 0) {
    add(
      'REPORTED_RECIPIENT',
      'Tài khoản này đã bị người dùng khác báo cáo',
      `Đã có ${ctx.reportCount} người báo cáo tài khoản này`,
    );
  }

  const keywords = findKeywords(input.note);
  if (keywords.length) {
    add(
      'SUSPICIOUS_NOTE',
      'Nội dung chuyển khoản có từ ngữ hay gặp trong các vụ lừa đảo',
      `Nội dung "${input.note}"`,
    );
  }

  if (input.sourceUrl && isSuspiciousDomain(input.sourceUrl)) {
    add(
      'SUSPICIOUS_LINK',
      'Trang bạn mở có tên miền giống trang nhái',
      `Tên miền ${hostOf(input.sourceUrl)}`,
    );
  }

  if (
    hourVN(ctx.now) < ODD_HOUR_END &&
    ctx.oddHourTransfers90d < ODD_HOUR_HABIT_MIN
  ) {
    add('ODD_HOUR', 'Bạn ít khi chuyển tiền vào giờ này');
  }

  if (ctx.monthlyBudget > 0) {
    const after = ctx.monthOutSoFar + input.amount;
    if (after > ctx.monthlyBudget) {
      add(
        'OVER_BUDGET',
        'Khoản này làm bạn vượt ngân sách tháng',
        `Sau lần này bạn đã chi ${formatVnd(after)} / ${formatVnd(ctx.monthlyBudget)}`,
      );
    }
  }

  return finalize(reasons);
}

/** Luật cho /quick-check: chấm nội dung ảnh, tin nhắn, trang web. */
export function assessContent(input: {
  text: string;
  url?: string;
  reportedAccounts: { account: string; count: number }[];
}): RiskAssessment {
  const reasons: RiskAssessment['reasons'] = [];
  const add = (code: RiskCode, message: string, evidence?: string) =>
    reasons.push({ code, message, ...(evidence ? { evidence } : {}) });
  const t = normalizeText(input.text ?? '');

  if (input.url && isSuspiciousDomain(input.url)) {
    add(
      'SUSPICIOUS_LINK',
      'Tên miền giống trang nhái',
      `Tên miền ${hostOf(input.url)}`,
    );
  }

  // "30%/ngày", "30% mỗi ngày", "lãi 5% một ngày"
  const ret = t.match(/(\d+(?:[.,]\d+)?)\s*%\s*(?:\/|moi|mot|1)\s*ngay/);
  if (ret || /(x2|x3|gap doi|nhan doi) (tai khoan|so tien|von)/.test(t)) {
    add(
      'HIGH_RETURN_CLAIM',
      'Hứa lợi nhuận cao bất thường',
      ret ? `Lợi nhuận ${ret[1]}%/ngày` : undefined,
    );
  }

  if (/nhiem vu|hoa hong|lam viec online|don ao|chot don/.test(t)) {
    add('TASK_KEYWORDS', 'Nhắc đến nhiệm vụ, hoa hồng nhận tiền');
  }

  if (
    /\bcoc\b|nap truoc|chuyen khoan truoc|phi kich hoat|phi giai ngan/.test(t)
  ) {
    add('DEPOSIT_REQUEST', 'Yêu cầu đặt cọc hoặc nạp tiền trước');
  }

  const reported = input.reportedAccounts.filter((a) => a.count > 0);
  if (reported.length) {
    const top = reported.sort((a, b) => b.count - a.count)[0];
    add(
      'REPORTED_RECIPIENT',
      'Số tài khoản trong nội dung đã bị báo cáo',
      `Đã có ${top.count} người báo cáo tài khoản ${top.account}`,
    );
  }

  return { ...finalize(reasons), unlockAfterSeconds: 0 };
}

function finalize(reasons: RiskAssessment['reasons']): RiskAssessment {
  const raw = reasons.reduce((s, r) => s + RISK_WEIGHTS[r.code], 0);
  const riskScore = Math.min(100, raw);
  const level = levelOf(riskScore);
  // Lý do nặng nhất lên đầu
  reasons.sort((a, b) => RISK_WEIGHTS[b.code] - RISK_WEIGHTS[a.code]);
  return { riskScore, level, reasons, unlockAfterSeconds: unlockAfter(level) };
}

export function hostOf(url: string): string {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `http://${url}`).hostname;
  } catch {
    return url;
  }
}
