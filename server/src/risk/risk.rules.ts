import { isIP } from 'net';
import { normalizeText } from '../common/categorize';
import { formatVnd, hourVN } from '../common/time';
import type { RiskLevel, RiskReason } from '../ai-client/ai-client.types';
import {
  isSuspiciousDomain,
  brandInHost,
  gamblingSite,
  impersonatedBrand,
  isOfficialDomain,
  lookalikeBrand,
  registrableDomain,
  URL_SHORTENERS,
} from './suspicious-domains';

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
  ACCOUNT_ALERT: 35,
  URGENCY_PRESSURE: 15,
  // Dùng cho /link-check (lần theo đường link)
  LINK_APK: 55,
  BRAND_IMPERSONATION: 45,
  GAMBLING_SITE: 45,
  LINK_ASKS_SECRET: 35,
  LINK_IP_HOST: 30,
  LINK_PUNYCODE: 30,
  LINK_REDIRECT_OTHER_DOMAIN: 15,
  LINK_SHORTENER: 15,
  LINK_NO_HTTPS: 10,
} as const;

export type RiskCode = keyof typeof RISK_WEIGHTS;

/**
 * Bị nhiều người báo cáo thì nặng hơn: từ 3 người trở lên cộng thêm điểm,
 * để riêng dấu hiệu này đã đủ mức medium (30 + 15 = 45 ≥ 40) và luôn có AI giải thích.
 */
export const REPORTED_MANY_MIN = 3;
export const REPORTED_MANY_BONUS = 15;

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

  let bonus = 0;
  if (ctx.reportCount > 0) {
    add(
      'REPORTED_RECIPIENT',
      'Tài khoản này đã bị người dùng khác báo cáo',
      `Đã có ${ctx.reportCount} người báo cáo tài khoản này`,
    );
    if (ctx.reportCount >= REPORTED_MANY_MIN) bonus += REPORTED_MANY_BONUS;
  }

  const keywords = findKeywords(input.note);
  if (keywords.length) {
    add(
      'SUSPICIOUS_NOTE',
      'Nội dung chuyển khoản có từ ngữ hay gặp trong các vụ lừa đảo',
      `Nội dung "${input.note}"`,
    );
  }

  if (input.sourceUrl) {
    const host = hostOf(input.sourceUrl);
    if (isSuspiciousDomain(input.sourceUrl)) {
      add(
        'SUSPICIOUS_LINK',
        'Trang bạn mở có tên miền giống trang nhái',
        `Tên miền ${host}`,
      );
    }
    const look = lookalikeBrand(host);
    if (look) {
      add(
        'BRAND_IMPERSONATION',
        `Tên miền viết na ná để nhìn nhầm thành ${look}`,
        `Tên miền ${host}`,
      );
    }
    if (gamblingSite(host)) {
      add(
        'GAMBLING_SITE',
        'Trang cờ bạc / cá độ hoặc xem bóng đá lậu — bất hợp pháp ở VN, nhồi quảng cáo cá độ và dễ dính mã độc',
        `Tên miền ${host}`,
      );
    }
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

  return finalize(reasons, bonus);
}

/**
 * Tin nhắn báo tài khoản / thẻ có vấn đề (đã bỏ dấu): bị khoá, tiêu dùng ở nước ngoài, giao dịch lạ,
 * cần huỷ giao dịch, xác thực / cập nhật thông tin...
 */
const ACCOUNT_ALERT_RE =
  /(tai khoan|the|vi|so du)\b.{0,50}?\b(bi khoa|tam khoa|se bi khoa|sap bi khoa|bi dong bang|bi tam ngung|het han|dang tieu dung|o nuoc ngoai|giao dich (bat thuong|la)|bi tru tien|bi xam nhap)|phat hien .{0,40}?(giao dich|dang nhap|tieu dung)|(huy|ngan chan) (giao dich|thanh toan)|xac thuc (lai|sinh trac|tai khoan|thong tin)|cap nhat (sinh trac|thong tin|tai khoan|cccd|can cuoc)/;

/**
 * Ép thời gian hoặc đe doạ (đã bỏ dấu): "hạn chót", "trong 24h", "ngay lập tức", "nếu không… sẽ bị khoá".
 * Tin OTP thật cũng có "hiệu lực trong 5 phút" nhưng không kèm link, nên luật chỉ tính khi có link.
 */
const URGENCY_RE =
  /han chot|trong (vong )?\d+ ?(h|gio|tieng|phut)\b|truoc \d+ ?(h|gio)\b|ngay lap tuc|khan cap|(neu|ne) khong .{0,40}?(se )?bi (khoa|dong bang|tam ngung|xu ly|phat|huy|thu hoi)/;

/** Luật cho /quick-check: chấm nội dung ảnh, tin nhắn, trang web. */
export function assessContent(input: {
  text: string;
  url?: string;
  reportedAccounts: { account: string; count: number }[];
  extraReasons?: RiskAssessment['reasons'];
  /** Nội dung có đường link (dùng cho ACCOUNT_ALERT). */
  hasLink?: boolean;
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

  // Báo tài khoản có vấn đề + bảo bấm link để xử lý. Ngân hàng, cơ quan nhà nước không gửi link
  // qua tin nhắn, nên chỉ tính khi nội dung có link.
  const alert = ACCOUNT_ALERT_RE.exec(t);
  if (alert && input.hasLink) {
    add(
      'ACCOUNT_ALERT',
      'Báo tài khoản có vấn đề rồi bảo bấm link để xử lý; ngân hàng không gửi link qua tin nhắn',
      `"${alert[0].trim()}"`,
    );
  }

  const urgency = URGENCY_RE.exec(t);
  if (urgency && input.hasLink) {
    add(
      'URGENCY_PRESSURE',
      'Hối thúc phải làm ngay kèm link; tổ chức thật không ép xử lý gấp qua link',
      `"${urgency[0].trim()}"`,
    );
  }

  let bonus = 0;
  const reported = input.reportedAccounts.filter((a) => a.count > 0);
  if (reported.length) {
    const top = reported.sort((a, b) => b.count - a.count)[0];
    add(
      'REPORTED_RECIPIENT',
      'Số tài khoản trong nội dung đã bị báo cáo',
      `Đã có ${top.count} người báo cáo tài khoản ${top.account}`,
    );
    if (top.count >= REPORTED_MANY_MIN) bonus += REPORTED_MANY_BONUS;
  }

  // Lý do đã tính sẵn ở bước khác (vd. luật link); bỏ trùng mã
  for (const r of input.extraReasons ?? []) {
    if (!reasons.some((x) => x.code === r.code)) reasons.push(r);
  }

  return { ...finalize(reasons, bonus), unlockAfterSeconds: 0 };
}

/** `bonus`: điểm cộng thêm ngoài trọng số cố định (vd. bị nhiều người báo cáo). */
function finalize(
  reasons: RiskAssessment['reasons'],
  bonus = 0,
): RiskAssessment {
  const raw = reasons.reduce((s, r) => s + RISK_WEIGHTS[r.code], bonus);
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

/** Kết quả lần theo link mà luật cần (xem link-check/link-inspector.ts). */
export type LinkFacts = {
  url: string;
  finalUrl: string;
  hosts: string[];
  isApk: boolean;
  title: string | null;
  asksPassword: boolean;
  asksOtpOrCard: boolean;
};

/** Luật cho /link-check: chấm đường đi của link và trang cuối. Chưa cộng điểm (finalize ở assessContent). */
export function linkReasons(f: LinkFacts): RiskAssessment['reasons'] {
  const reasons: RiskAssessment['reasons'] = [];
  const add = (code: RiskCode, message: string, evidence?: string) =>
    reasons.push({ code, message, ...(evidence ? { evidence } : {}) });

  const first = hostOf(f.url).toLowerCase();
  const last = hostOf(f.finalUrl).toLowerCase();
  const hosts = f.hosts.map((h) => h.toLowerCase());

  const lookalike = hosts.find((h) => isSuspiciousDomain(h));
  if (lookalike)
    add(
      'SUSPICIOUS_LINK',
      'Tên miền giống trang nhái',
      `Tên miền ${lookalike}`,
    );

  if (f.isApk)
    add(
      'LINK_APK',
      'Link tải về file cài ứng dụng (APK) ngoài kho ứng dụng chính thức',
      `File từ ${last}`,
    );

  const brand = f.title ? impersonatedBrand(f.title, last) : null;
  // Đã nằm trong danh sách nhái (SUSPICIOUS_LINK) thì không tính thêm lần nữa.
  // Tên miền mang tên thương hiệu, hoặc viết na ná để nhìn nhầm (rnicrosoft → microsoft).
  const hostBrandAt = lookalike
    ? undefined
    : hosts.find((h) => brandInHost(h) || lookalikeBrand(h));
  if (brand)
    add(
      'BRAND_IMPERSONATION',
      `Trang tự nhận là ${brand} nhưng không nằm trên tên miền chính chủ`,
      `Tiêu đề "${f.title}" trên ${last}`,
    );
  else if (hostBrandAt)
    add(
      'BRAND_IMPERSONATION',
      `Tên miền mang tên ${brandInHost(hostBrandAt) ?? lookalikeBrand(hostBrandAt)} nhưng không phải tên miền chính chủ`,
      `Tên miền ${hostBrandAt}`,
    );

  const gambling = hosts.find((h) => gamblingSite(h));
  if (gambling)
    add(
      'GAMBLING_SITE',
      'Trang cờ bạc / cá độ hoặc xem bóng đá lậu — bất hợp pháp ở VN, nhồi quảng cáo cá độ và dễ dính mã độc',
      `Tên miền ${gambling}`,
    );

  if ((f.asksPassword || f.asksOtpOrCard) && !isOfficialDomain(last)) {
    const what = [
      f.asksPassword ? 'mật khẩu' : null,
      f.asksOtpOrCard ? 'OTP hoặc số thẻ' : null,
    ]
      .filter(Boolean)
      .join(', ');
    add('LINK_ASKS_SECRET', `Trang đòi nhập ${what}`, `Trên tên miền ${last}`);
  }

  const ipHost = hosts.find((h) => isIP(h.replace(/^\[|\]$/g, '')));
  if (ipHost)
    add(
      'LINK_IP_HOST',
      'Link dùng địa chỉ IP thay cho tên miền',
      `Địa chỉ ${ipHost}`,
    );

  const puny = hosts.find((h) =>
    h.split('.').some((l) => l.startsWith('xn--')),
  );
  if (puny)
    add(
      'LINK_PUNYCODE',
      'Tên miền dùng ký tự đặc biệt dễ nhìn nhầm với tên miền thật',
      `Tên miền ${puny}`,
    );

  if (registrableDomain(first) !== registrableDomain(last))
    add(
      'LINK_REDIRECT_OTHER_DOMAIN',
      'Link chuyển sang một tên miền khác',
      `${first} → ${last}`,
    );

  if (
    hosts.some(
      (h) => URL_SHORTENERS.has(registrableDomain(h)) || URL_SHORTENERS.has(h),
    )
  )
    add('LINK_SHORTENER', 'Link rút gọn che mất địa chỉ thật', `Qua ${first}`);

  if (f.finalUrl.startsWith('http:'))
    add('LINK_NO_HTTPS', 'Trang cuối không dùng kết nối bảo mật (https)', last);

  return reasons;
}
