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
