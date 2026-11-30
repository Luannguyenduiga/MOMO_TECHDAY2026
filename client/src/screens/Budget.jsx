import { useEffect, useState } from 'react';
import FeatureScreen from '../components/FeatureScreen.jsx';
import { getBudget, setBudget } from '../api.js';
import EmptyKoala from '../components/EmptyKoala.jsx';

const vnd = new Intl.NumberFormat('vi-VN');
const money = (n) => `${vnd.format(n ?? 0)} đ`;

const CATEGORY_LABEL = {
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

// F3: ngân sách tháng thật (đặt và đọc từ backend) và chi theo nhóm của tháng.
// Ngân sách theo nhóm, mục tiêu tiết kiệm và gói định kỳ chưa có API.
export function F3Budget() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  function load() {
    return getBudget().then(setData).catch(setError);
  }

  useEffect(() => {
    load();
  }, []);

  function openEditor() {
    setDraft(data?.monthlyBudget > 0 ? String(data.monthlyBudget) : '');
    setEditing((v) => !v);
  }

  async function save(e) {
    e.preventDefault();
    const value = Number(draft.replace(/\D/g, '') || 0);
    setBusy(true);
    setError(null);
    try {
      await setBudget(value);
      await load();
      setEditing(false);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const hasBudget = data?.monthlyBudget > 0;
  const used = data?.totalOut ?? 0;
  const pct = hasBudget ? Math.min(100, Math.round((used / data.monthlyBudget) * 100)) : 0;
  const over = hasBudget && used > data.monthlyBudget;

  let status = 'Đang tải…';
  if (data) {
    if (!hasBudget) status = 'Chưa đặt ngân sách tháng.';
    else if (over) status = `Vượt ngân sách ${money(used - data.monthlyBudget)}`;
    else status = `Còn ${money(data.budgetRemaining)}`;
  }

  return (
    <FeatureScreen title="Ngân sách & mục tiêu" subtitle="Từng bước đến điều bạn muốn." active="chart">
      <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1.5 rounded-2xl bg-mauve p-4 text-white">
        <div className="flex items-center justify-between text-[10px] font-semibold">
          <span>NGÂN SÁCH THÁNG {data?.month ?? '…'}</span>
          <button type="button" onClick={openEditor} className="font-bold">
            {editing ? 'Đóng' : 'Chỉnh sửa'}
          </button>
        </div>
        <p className="whitespace-nowrap text-[18px] font-bold">
          {hasBudget ? `${money(used)} / ${money(data.monthlyBudget)}` : `Đã chi ${money(used)}`}
        </p>
        <p className="text-[12px]">{status}</p>
        {hasBudget && (
          <div className="mt-1 h-1.5 rounded-full bg-white/25">
            <div className="h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>

      {editing && (
        <form onSubmit={save} className="flex flex-col gap-2.5 rounded-2xl bg-soft p-3.5">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold text-muted">Ngân sách tháng (để 0 để bỏ)</span>
            <input
              inputMode="numeric"
              value={draft ? vnd.format(Number(draft)) : ''}
              onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))}
              placeholder="13.000.000"
              className="rounded-xl bg-white p-3 text-[14px] text-ink outline-none ring-brand focus:ring-2"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-mauve p-[13px] text-[14px] font-bold text-white disabled:opacity-50"
          >
            {busy ? 'Đang lưu…' : 'Lưu ngân sách'}
          </button>
        </form>
      )}

      {error && <p className="text-[12px] text-danger">{error.message}</p>}
      </div>

      <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-2.5">
        <h2 className="text-[15px] font-semibold">Chi theo nhóm tháng này</h2>
        {data && data.byCategory.length === 0 && (
          <EmptyKoala compact>Chưa có khoản chi nào trong tháng.</EmptyKoala>
        )}
        {data?.byCategory.map((c) => (
          <div key={c.category} className="flex items-center justify-between text-[12px]">
            <span className="font-semibold">{CATEGORY_LABEL[c.category] ?? c.category}</span>
            <span className="font-bold">
              {money(c.amount)}
              {c.changePct !== null && (
                <span className={`ml-1.5 font-semibold ${c.changePct > 0 ? 'text-danger' : 'text-ok'}`}>
                  {c.changePct > 0 ? '+' : ''}
                  {c.changePct}%
                </span>
              )}
            </span>
          </div>
        ))}
      </div>

      <p className="text-[10px] text-muted">
        Phần trăm so với tháng trước. Ngân sách hiện đặt cho cả tháng, chưa chia theo nhóm.
      </p>
      </div>
    </FeatureScreen>
  );
}
