import { isIP } from 'net';
import { linkReasons, type RiskAssessment } from '../risk/risk.rules';
import { normalizeUrl } from './link-inspector';

/** Số link tối đa lấy ra từ một nội dung (tin nhắn lừa đảo thường chỉ có 1–2 link). */
export const MAX_LINKS = 3;

/**
 * Đuôi tên miền chấp nhận khi link viết thiếu "https://" (vd. "bit.ly/abc", "shopee-sale.top").
 * Có danh sách để không nhận nhầm "v.v", "3.5", "tp.hcm" là link.
 */
const BARE_TLDS = new Set([
  'com',
  'vn',
  'net',
  'org',
  'info',
  'biz',
  'top',
  'xyz',
  'site',
  'online',
  'shop',
  'store',
  'club',
  'vip',
  'pro',
  'app',
  'link',
  'live',
  'click',
  'icu',
  'fun',
  'sbs',
  'cfd',
  'cc',
  'me',
  'io',
  'co',
  'ly',
  'gl',
  'gd',
  'id',
  'li',
  'asia',
  'us',
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'cn',
  'ru',
  'tv',
  'ws',
  'buzz',
  'today',
  'work',
  'win',
  'bid',
  'loan',
  'money',
  'finance',
  'bet',
  'example',
]);

/** Gỡ các cách viết che link hay gặp: hxxp, [.], (.), [dot]. */
function deobfuscate(text: string): string {
  return text
    .replace(/\bhxxp(s?):\/\//gi, 'http$1://')
    .replace(/\s*[[(]\s*(?:\.|dot)\s*[\])]\s*/gi, '.');
}

const URL_RE =
  /\bhttps?:\/\/[^\s<>"'“”‘’]+|(?<![@\w.-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?::\d{2,5})?(?:\/[^\s<>"'“”‘’]*)?|\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{2,5})?(?:\/[^\s<>"'“”‘’]*)?/gi;

/** Bỏ dấu câu dính ở cuối link: "bit.ly/abc." → "bit.ly/abc". */
function trimTail(s: string): string {
  let out = s.replace(/[.,;:!?…]+$/, '');
  // Ngoặc đóng thừa (link nằm trong ngoặc)
  while (/[)\]}]$/.test(out)) {
    const close = out.slice(-1);
    const open = { ')': '(', ']': '[', '}': '{' }[close]!;
    if (out.split(open).length >= out.split(close).length) break;
    out = out.slice(0, -1).replace(/[.,;:!?…]+$/, '');
  }
  return out;
}

/** Link tìm thấy trong chữ (OCR, tin nhắn dán vào), đã chuẩn hoá, không trùng, tối đa `max`. */
export function extractLinks(text: string, max = MAX_LINKS): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const m of deobfuscate(text).matchAll(URL_RE)) {
    const raw = trimTail(m[0]);
    const hasScheme = /^https?:\/\//i.test(raw);
    let url: URL;
    try {
      url = normalizeUrl(raw);
    } catch {
      continue;
    }
    const host = url.hostname.toLowerCase();
    if (!hasScheme && !isIP(host)) {
      const tld = host.split('.').pop() ?? '';
      if (!BARE_TLDS.has(tld)) continue;
    }
    const key = url.toString().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(url.toString());
    if (found.length >= max) break;
  }
  return found;
}

export type FoundLink = {
  url: string;
  host: string;
  reasons: RiskAssessment['reasons'];
};

/**
 * Chấm link bằng luật KHÔNG mở trang (không gửi request nào tới link): tên miền nhái, rút gọn,
 * IP, punycode, đuôi .apk, http. Muốn biết link trỏ tới đâu thì người dùng bấm "Kiểm tra link"
 * (POST /link-check).
 */
export function checkLinkWithoutOpening(url: string): FoundLink {
  const u = new URL(url);
  return {
    url,
    host: u.hostname,
    reasons: linkReasons({
      url,
      finalUrl: url,
      hosts: [u.hostname],
      isApk: /\.apk$/i.test(u.pathname),
      title: null,
      asksPassword: false,
      asksOtpOrCard: false,
    }),
  };
}
