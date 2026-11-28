import { getTransactions } from './api.js';

// Số liệu chi tiêu theo tuần, tính ở client từ /transactions (giờ VN, tuần bắt đầu thứ Hai)

const VN_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export const vnDate = (iso) => VN_DAY.format(new Date(iso)); // 'YYYY-MM-DD' theo giờ VN
export const addDays = (ymd, n) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const dm = (ymd) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
export const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

// Chi theo từng ngày và theo nhóm của tuần này và tuần trước
export async function loadWeeks() {
  const today = vnDate(new Date());
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const thisStart = addDays(today, -((dow + 6) % 7));
  const prevStart = addDays(thisStart, -7);
  const months = [...new Set([prevStart.slice(0, 7), thisStart.slice(0, 7)])];
  const lists = await Promise.all(months.map((m) => getTransactions(m)));
  const outs = lists.flat().filter((t) => t.type === 'out');

  const inRange = (start) => {
    const end = addDays(start, 6);
    return outs.filter((t) => {
      const d = vnDate(t.createdAt);
      return d >= start && d <= end;
    });
  };
  const dayOf = (start, i) => {
    const date = addDays(start, i);
    const day = outs.filter((t) => vnDate(t.createdAt) === date);
    return { date, amount: day.reduce((s, t) => s + t.amount, 0), count: day.length };
  };
  const byCategory = (list) => {
    const map = new Map();
    for (const t of list) map.set(t.category, (map.get(t.category) ?? 0) + t.amount);
    return map;
  };

  const days = WEEKDAYS.map((label, i) => ({ label, ...dayOf(thisStart, i) }));
  const prevDays = WEEKDAYS.map((_, i) => dayOf(prevStart, i));
  const total = days.reduce((s, d) => s + d.amount, 0);
  const prevTotal = prevDays.reduce((s, d) => s + d.amount, 0);

  const cur = byCategory(inRange(thisStart));
  const prev = byCategory(inRange(prevStart));
  const categories = [...new Set([...cur.keys(), ...prev.keys()])].map((category) => ({
    category,
    amount: cur.get(category) ?? 0,
    prevAmount: prev.get(category) ?? 0,
  }));

  return {
    start: thisStart,
    end: addDays(thisStart, 6),
    days,
    total,
    prevTotal,
    changePct: prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null,
    categories,
  };
}

// Tên hiển thị của từng nhóm chi tiêu
export const CATEGORY_NAME = {
  food: 'Ăn uống',
  shopping: 'Mua sắm',
  bills: 'Hoá đơn',
  transport: 'Đi lại',
  family: 'Gia đình',
  entertainment: 'Giải trí',
  health: 'Sức khoẻ',
  transfer: 'Chuyển khoản',
  other: 'Khác',
};
