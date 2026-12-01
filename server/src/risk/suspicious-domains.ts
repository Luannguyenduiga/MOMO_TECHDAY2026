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
  // Thương hiệu toàn cầu hay bị nhái tên miền (microsoft → rnicrosoft...)
  { name: 'Microsoft', match: /\bmicrosoft\b/, domains: ['microsoft.com'] },
  {
    name: 'Google',
    match: /\bgoogle\b/,
    domains: ['google.com', 'google.com.vn'],
  },
  { name: 'Apple', match: /\bapple\b/, domains: ['apple.com'] },
  { name: 'Facebook', match: /\bfacebook\b/, domains: ['facebook.com'] },
  { name: 'PayPal', match: /\bpaypal\b/, domains: ['paypal.com'] },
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
  { key: 'microsoft', brand: 'Microsoft' },
  { key: 'google', brand: 'Google' },
  { key: 'apple', brand: 'Apple' },
  { key: 'facebook', brand: 'Facebook' },
  { key: 'paypal', brand: 'PayPal' },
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

/**
 * Chuẩn hoá các ký tự dễ nhìn nhầm về dạng gốc, CHỈ để so sánh (không hiển thị).
 * "rn"→"m", "vv"→"w", số 0/1/3/4/5/7/8 → chữ tương ứng. Bắt tên miền nhái kiểu
 * "rnicrosoft" (rn→m), "g00gle" (0→o), "paypa1" (1→l).
 */
function deglyph(s: string): string {
  return s
    .toLowerCase()
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    .replace(/0/g, 'o')
    .replace(/1/g, 'l')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/8/g, 'b')
    .replace(/\$/g, 's')
    .replace(/!/g, 'i');
}

/**
 * Tên miền "nhìn nhầm" thành một thương hiệu: sau khi chuẩn hoá ký tự dễ nhầm thì chứa tên thương
 * hiệu, nhưng bản gốc không phải tên miền chính chủ. Chỉ xét brand tên dài (≥ 5 ký tự) để tránh
 * báo nhầm (vcb, acb, evn...). Ví dụ: "rnicrosoft.com" → "microsoft" → giả mạo Microsoft.
 */
export function lookalikeBrand(host: string): string | null {
  const label = host.toLowerCase().replace(/^www\./, '');
  const norm = deglyph(label);
  if (norm === label) return null; // không có ký tự nhìn nhầm nào bị thay → bỏ qua
  const domain = registrableDomain(host);
  for (const { key, brand } of BRAND_HOST_KEYS) {
    if (key.length < 5) continue;
    if (!norm.includes(key)) continue;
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

/**
 * Trang cờ bạc / cá độ online (bất hợp pháp ở VN, hay gắn với lừa đảo và rửa tiền).
 * `GAMBLING_WORDS`: tên đủ đặc trưng → khớp chuỗi con.
 */
const GAMBLING_WORDS = [
  'casino',
  'taixiu',
  'xocdia',
  'nohu',
  'gamebai',
  'danhbai',
  'keonhacai',
  'nhacai',
  'soicau',
  'sunwin',
  'rikvip',
  'hitclub',
  'typhu88',
  'kubet',
  'debet',
  '789bet',
  '789club',
  '33win',
  'f8bet',
  'sodo',
  'vwin',
  'ae888',
  'good88',
  'sv388',
  'sv368',
  'jun88',
  'new88',
  'bong88',
  'sin88',
  'may88',
  '78win',
  'ric88',
  '8day',
  'qh88',
  'shbet',
  '8xbet',
];

/**
 * Trang xem bóng đá / phim lậu — bất hợp pháp, nhồi quảng cáo cá độ, hay dính mã độc.
 * Tên đặc trưng → khớp chuỗi con (bắt cả biến thể có số: xoilac8k, xoilac66...).
 */
const PIRATE_STREAM_WORDS = [
  'xoilac',
  'xoivo',
  'cakhia',
  'caheo',
  'socolive',
  'rakhoi',
  'banhkhuc',
  'vaoroi',
  'thapcam',
  '90phut',
  'mitom',
  'vebotv',
  'bilutv',
  'turelu',
];

/** Tên nhà cái ngắn / có số — khớp THEO PHẦN của tên miền (split bởi `.` `-`) để tránh báo nhầm. */
const GAMBLING_TOKENS = new Set([
  'w88',
  'm88',
  'fb88',
  'go88',
  'b52',
  'ok9',
  'j88',
  'hi88',
  'mu88',
  'vn88',
  'fun88',
  'v9bet',
  'win88',
  'bet88',
  '188bet',
  'iwin',
  'ee88',
  'za88',
  'mi88',
  'nbet',
  'mb66',
  'net88',
  'f168',
]);

/** Tên miền là trang cờ bạc / cá độ, hoặc trang xem bóng đá / phim lậu nhồi quảng cáo cá độ. */
export function gamblingSite(host: string): boolean {
  const label = host.toLowerCase().replace(/^www\./, '');
  if (GAMBLING_WORDS.some((w) => label.includes(w))) return true;
  if (PIRATE_STREAM_WORDS.some((w) => label.includes(w))) return true;
  return label.split(/[.-]/).some((p) => GAMBLING_TOKENS.has(p));
}
