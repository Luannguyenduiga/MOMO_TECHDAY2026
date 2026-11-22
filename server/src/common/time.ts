/** Thời gian theo giờ Việt Nam (UTC+7). DB lưu UTC, API trả về "+07:00". */

export const VN_OFFSET_MS = 7 * 3600_000;
export const DAY_MS = 86_400_000;

/** "2026-11" → [đầu tháng, đầu tháng sau) theo giờ VN, đổi ra UTC để query. */
export function monthRangeVN(month: string): { gte: Date; lt: Date } {
  const [y, m] = month.split('-').map(Number);
  return {
    gte: new Date(Date.UTC(y, m - 1, 1) - VN_OFFSET_MS),
    lt: new Date(Date.UTC(y, m, 1) - VN_OFFSET_MS),
  };
}

/** Tháng hiện tại theo giờ VN, dạng "YYYY-MM". */
export function monthOfVN(d: Date): string {
  return new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 7);
}

/** "2026-11" → "2026-10". */
export function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}

/** Giờ trong ngày (0–23) theo giờ VN. */
export function hourVN(d: Date): number {
  return new Date(d.getTime() + VN_OFFSET_MS).getUTCHours();
}

/** "YYYY-MM-DD" theo giờ VN. */
export function dateVN(d: Date): string {
  return new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

/** YYYY-MM-DDTHH:mm:ss+07:00 */
export function toVNIso(d: Date): string {
  return (
    new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 19) + '+07:00'
  );
}

/** 8000000 → "8.000.000đ" (không phụ thuộc ICU của máy chạy). */
export function formatVnd(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const digits = Math.abs(Math.round(amount))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${digits}đ`;
}
