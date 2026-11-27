import { Category } from '@prisma/client';

/**
 * Phân loại giao dịch bằng luật và từ khoá (categorySource = rule).
 * Duyệt theo thứ tự, luật đầu tiên khớp sẽ thắng: luật cụ thể đặt trước
 * (ví dụ "grabfood" phải vào food trước khi "grab" vào transport).
 */
const RULES: [Category, RegExp][] = [
  [
    'food',
    /grabfood|shopeefood|baemin|highlands|phuc long|starbucks|cafe|ca phe|tra sua|com tam|pho |bun |banh mi|kfc|lotteria|circle k|winmart|bach hoa xanh/,
  ],
  ['transport', /grab|be group|xanh sm|gojek|petrolimex|xang|vetc|gui xe/],
  [
    'shopping',
    /shopee|lazada|tiki|tiktok shop|uniqlo|thegioididong|dien may xanh/,
  ],
  [
    'bills',
    /dien luc|evn|cap nuoc|nuoc sach|fpt telecom|viettel|vnpt|internet|tien nha|chung cu/,
  ],
  ['entertainment', /netflix|spotify|youtube|cgv|galaxy cinema|steam/],
  [
    'health',
    /nha thuoc|pharmacity|long chau|benh vien|phong kham|bao hiem y te/,
  ],
  ['family', /\bme\b|\bbo\b|gui me|gui bo|bo me/],
];

/** Bỏ dấu tiếng Việt, đưa về chữ thường để so từ khoá. */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase();
}

/** Nhóm theo luật, hoặc `null` nếu không luật nào khớp (khi đó nên hỏi AI). */
export function matchRule(
  counterpartyName: string,
  note: string,
): Category | null {
  const text = ` ${normalizeText(`${counterpartyName} ${note}`)} `;
  for (const [category, re] of RULES) {
    if (re.test(text)) return category;
  }
  return null;
}

/** Không luật nào khớp thì tạm xếp `transfer`; AiCategorizerService sẽ phân loại lại sau. */
export function categorize(counterpartyName: string, note: string): Category {
  return matchRule(counterpartyName, note) ?? 'transfer';
}
