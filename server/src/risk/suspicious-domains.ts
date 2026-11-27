/**
 * Tên miền nhái soạn sẵn (thay cho kiểm tuổi tên miền WHOIS, ngoài phạm vi).
 * Dữ liệu demo dùng đuôi .example; thêm tên miền thật đã được cảnh báo vào đây.
 */
export const SUSPICIOUS_DOMAINS = [
  'shopee-sale.example',
  'shopee-flashsale.example',
  'lazada-sale.example',
  'tiki-khuyenmai.example',
  'shop-la.example',
  'momo-hoantien.example',
  'vietcombank-xacthuc.example',
  'nhan-qua-tri-an.example',
];

/** Tên thương hiệu hay bị nhái: xuất hiện trong tên miền lạ kèm từ dụ dỗ thì đáng ngờ. */
const BRANDS = [
  'shopee',
  'lazada',
  'tiki',
  'momo',
  'vietcombank',
  'techcombank',
  'mbbank',
  'zalopay',
];
const LURES = [
  'sale',
  'khuyenmai',
  'hoantien',
  'xacthuc',
  'tri-an',
  'nhanqua',
  'qua-tang',
  'freeship',
];

export function isSuspiciousDomain(url: string): boolean {
  let host: string;
  try {
    host = new URL(
      /^https?:\/\//i.test(url) ? url : `http://${url}`,
    ).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (SUSPICIOUS_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`)))
    return true;
  // Ví dụ "shopee-sale99.top": có thương hiệu + từ dụ dỗ, nhưng không phải tên miền chính chủ
  const label = host.split('.').slice(0, -1).join('.');
  return (
    BRANDS.some((b) => label.includes(b)) &&
    LURES.some((l) => label.includes(l))
  );
}

// ===================== Dùng cho /link-check =====================

/** Đuôi 2 cấp hay gặp: "abc.com.vn" có tên miền gốc là "abc.com.vn", không phải "com.vn". */
const TWO_LEVEL_SUFFIXES = new Set([
  'com.vn',
  'net.vn',
  'org.vn',
  'gov.vn',
  'edu.vn',
  'info.vn',
  'biz.vn',
  'name.vn',
  'pro.vn',
  'health.vn',
  'ac.vn',
  'int.vn',
  'co.uk',
  'com.au',
  'com.sg',
  'com.cn',
  'co.jp',
]);

/** Tên miền gốc (eTLD+1, gần đúng): "m.shopee.vn" → "shopee.vn", "online.vietcombank.com.vn" → "vietcombank.com.vn". */
export function registrableDomain(host: string): string {
  const h = host
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^www\./, '');
  const parts = h.split('.');
  if (parts.length <= 2) return h;
  const last2 = parts.slice(-2).join('.');
  return TWO_LEVEL_SUFFIXES.has(last2) ? parts.slice(-3).join('.') : last2;
}

/** Dịch vụ rút gọn link: không nhìn thấy đích thật trước khi bấm. */
export const URL_SHORTENERS = new Set([
  'bit.ly',
  'bitly.com',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'cutt.ly',
  'rb.gy',
  'is.gd',
  'v.gd',
  's.id',
  'shorturl.at',
  'tiny.cc',
  'ow.ly',
  't.ly',
  'rebrand.ly',
  'buff.ly',
  'short.gy',
  'shorten.asia',
  'surl.li',
  'tinyurl.vn',
]);

/**
 * Thương hiệu hay bị mạo danh và tên miền chính chủ.
 * `match`: cách viết trong tiêu đề trang (đã bỏ dấu, chữ thường).
 */
export const OFFICIAL_BRANDS: {
  name: string;
  match: RegExp;
  domains: string[];
}[] = [
  { name: 'Shopee', match: /\bshopee\b/, domains: ['shopee.vn', 'shopee.com'] },
  { name: 'Lazada', match: /\blazada\b/, domains: ['lazada.vn', 'lazada.com'] },
  { name: 'Tiki', match: /\btiki\b/, domains: ['tiki.vn'] },
  { name: 'MoMo', match: /\bmomo\b/, domains: ['momo.vn'] },
  { name: 'ZaloPay', match: /\bzalo ?pay\b/, domains: ['zalopay.vn'] },
  {
    name: 'Vietcombank',
    match: /\bvietcombank\b|\bvcb\b/,
    domains: ['vietcombank.com.vn'],
  },
  {
    name: 'Techcombank',
    match: /\btechcombank\b/,
    domains: ['techcombank.com', 'techcombank.com.vn'],
  },
  {
    name: 'MB Bank',
    match: /\bmb ?bank\b/,
    domains: ['mbbank.com.vn', 'mbbank.vn'],
  },
  { name: 'BIDV', match: /\bbidv\b/, domains: ['bidv.com.vn'] },
  { name: 'VietinBank', match: /\bvietinbank\b/, domains: ['vietinbank.vn'] },
  { name: 'Agribank', match: /\bagribank\b/, domains: ['agribank.com.vn'] },
  { name: 'VPBank', match: /\bvpbank\b/, domains: ['vpbank.com.vn'] },
  { name: 'TPBank', match: /\btpbank\b/, domains: ['tpb.vn', 'tpbank.vn'] },
  { name: 'ACB', match: /\bacb\b/, domains: ['acb.com.vn'] },
  { name: 'Sacombank', match: /\bsacombank\b/, domains: ['sacombank.com.vn'] },
  { name: 'VIB', match: /\bvib\b/, domains: ['vib.com.vn'] },
  { name: 'SHB', match: /\bshb\b/, domains: ['shb.com.vn'] },
  { name: 'HDBank', match: /\bhdbank\b/, domains: ['hdbank.com.vn'] },
  { name: 'OCB', match: /\bocb\b/, domains: ['ocb.com.vn'] },
  { name: 'MSB', match: /\bmsb\b/, domains: ['msb.com.vn'] },
  { name: 'SeABank', match: /\bseabank\b/, domains: ['seabank.com.vn'] },
  { name: 'Eximbank', match: /\beximbank\b/, domains: ['eximbank.com.vn'] },
  { name: 'LPBank', match: /\blpbank\b/, domains: ['lpbank.com.vn'] },
  { name: 'VNPAY', match: /\bvnpay\b/, domains: ['vnpay.vn'] },
  {
    name: 'Viettel Money',
    match: /\bviettel ?money\b/,
    domains: ['viettelmoney.vn'],
  },
  {
    name: 'Bộ Công an',
    match: /\bbo cong an\b/,
    domains: ['bocongan.gov.vn', 'mps.gov.vn'],
  },
  { name: 'VNeID', match: /\bvneid\b/, domains: ['vneid.gov.vn'] },
  {
    name: 'EVN',
    match: /\bevn\b|dien luc/,
    domains: [
      'evn.com.vn',
      'evnhcmc.vn',
      'evnhanoi.vn',
      'evnspc.vn',
      'evncpc.com.vn',
      'evnnpc.vn',
    ],
  },
];

/** Thương hiệu được nhắc trong tiêu đề mà tên miền không phải của thương hiệu đó. */
export function impersonatedBrand(title: string, host: string): string | null {
  const t = normalizeTitle(title);
  const domain = registrableDomain(host);
  for (const b of OFFICIAL_BRANDS) {
    if (b.match.test(t) && !b.domains.includes(domain)) return b.name;
  }
  return null;
}

/**
 * Cách viết tên thương hiệu trong tên miền. Tên ngắn (≤ 4 ký tự) phải đứng thành một phần riêng
 * ("momo-hoantien.top", "evn.online") để không bắt nhầm "devnet", "tikivn"... vẫn bắt được tên dài
 * viết liền ("vietcombankxacthuc.top").
 */
const BRAND_HOST_KEYS: { key: string; brand: string }[] = [
  { key: 'shopee', brand: 'Shopee' },
  { key: 'lazada', brand: 'Lazada' },
  { key: 'tiki', brand: 'Tiki' },
  { key: 'momo', brand: 'MoMo' },
  { key: 'zalopay', brand: 'ZaloPay' },
  { key: 'vietcombank', brand: 'Vietcombank' },
  { key: 'vcb', brand: 'Vietcombank' },
  { key: 'techcombank', brand: 'Techcombank' },
  { key: 'mbbank', brand: 'MB Bank' },
  { key: 'bidv', brand: 'BIDV' },
  { key: 'vietinbank', brand: 'VietinBank' },
  { key: 'agribank', brand: 'Agribank' },
  { key: 'vpbank', brand: 'VPBank' },
  { key: 'tpbank', brand: 'TPBank' },
  { key: 'acb', brand: 'ACB' },
  { key: 'sacombank', brand: 'Sacombank' },
  { key: 'vib', brand: 'VIB' },
  { key: 'shb', brand: 'SHB' },
  { key: 'hdbank', brand: 'HDBank' },
  { key: 'ocb', brand: 'OCB' },
  { key: 'msb', brand: 'MSB' },
  { key: 'seabank', brand: 'SeABank' },
  { key: 'eximbank', brand: 'Eximbank' },
  { key: 'lpbank', brand: 'LPBank' },
  { key: 'vnpay', brand: 'VNPAY' },
  { key: 'viettelmoney', brand: 'Viettel Money' },
  { key: 'bocongan', brand: 'Bộ Công an' },
  { key: 'vneid', brand: 'VNeID' },
  { key: 'evn', brand: 'EVN' },
];

/** Tên miền chứa tên thương hiệu nhưng không phải tên miền chính chủ của thương hiệu đó. */
export function brandInHost(host: string): string | null {
  const domain = registrableDomain(host);
  const label = host.toLowerCase().replace(/^www\./, '');
  const parts = label.split(/[.-]/);
  for (const { key, brand } of BRAND_HOST_KEYS) {
    const found = key.length <= 4 ? parts.includes(key) : label.includes(key);
    if (!found) continue;
    const official = OFFICIAL_BRANDS.find((b) => b.name === brand);
    if (official && !official.domains.includes(domain)) return brand;
  }
  return null;
}

/** Tên miền thuộc một thương hiệu chính chủ trong danh sách. */
export function isOfficialDomain(host: string): boolean {
  const domain = registrableDomain(host);
  return OFFICIAL_BRANDS.some((b) => b.domains.includes(domain));
}

function normalizeTitle(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase();
}
