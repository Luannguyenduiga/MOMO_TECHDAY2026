import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import FeatureScreen from '../components/FeatureScreen.jsx';
import { readLastCheck, saveLastCheck } from '../lastCheck.js';
import { dm, loadWeeks } from '../weekly.js';
import { canUseFaceId, faceIdToken } from '../webauthn.js';
import {
  actOnTransfer,
  chatAssistant,
  checkLink,
  checkTransfer,
  clearSession,
  createReport,
  depositVault,
  getDemoSession,
  getMe,
  getMonthlyInsights,
  getScamGuide,
  getTransactions,
  getVault,
  getWallet,
  lookupInternalAccount,
  releaseVault,
  setPin,
  updateTransactionCategory,
  uploadQuickCheck,
  verifyPin,
} from '../api.js';
import EmptyKoala from '../components/EmptyKoala.jsx';
import blob from '../assets/figma/landing-blob.svg';

export { F6Anomaly } from './Anomaly.jsx';
export { F3Budget } from './Budget.jsx';

// ---- Dữ liệu & định dạng dùng chung ----------------------------------------

const vnd = new Intl.NumberFormat('vi-VN');
const money = (n) => `${vnd.format(n ?? 0)} đ`;

const CATEGORY = {
  food: 'Ăn uống',
  shopping: 'Mua sắm',
  bills: 'Hóa đơn',
  transport: 'Đi lại',
  family: 'Gia đình',
  entertainment: 'Giải trí',
  health: 'Sức khỏe',
  transfer: 'Chuyển khoản',
  other: 'Khác',
};

const BANKS = ['VCB', 'MB', 'TCB', 'BIDV', 'VTB', 'ACB', 'TPB', 'VPB', 'MOMO'];
const BANK_DETAILS = {
  VCB: { name: 'Vietcombank', logo: 'https://cdn.vietqr.io/img/VCB.png' },
  MB: { name: 'MBBank', logo: 'https://cdn.vietqr.io/img/MB.png' },
  TCB: { name: 'Techcombank', logo: 'https://cdn.vietqr.io/img/TCB.png' },
  BIDV: { name: 'BIDV', logo: 'https://cdn.vietqr.io/img/BIDV.png' },
  VTB: { name: 'VietinBank', logo: 'https://cdn.vietqr.io/img/ICB.png' },
  ACB: { name: 'ACB', logo: 'https://cdn.vietqr.io/img/ACB.png' },
  TPB: { name: 'TPBank', logo: 'https://cdn.vietqr.io/img/TPB.png' },
  VPB: { name: 'VPBank', logo: 'https://cdn.vietqr.io/img/VPB.png' },
  MOMO: { name: 'MoMo', logo: 'https://cdn.vietqr.io/img/momo.png' },
  KHOANDA: { name: 'KHOANDA', logo: '/favicon.svg' },
};

const RISK = {
  high: { label: '! RỦI RO CAO', title: 'Khoan chuyển khoản này', box: 'bg-blush', tone: 'text-danger' },
  medium: { label: '! CẦN CHÚ Ý', title: 'Dừng một nhịp đã nhé', box: 'bg-amber', tone: 'text-amber-ink' },
  low: { label: '✓ RỦI RO THẤP', title: 'Chưa thấy dấu hiệu bất thường', box: 'bg-lav', tone: 'text-ok' },
};

// chuẩn hóa tên tài khoản ngân hàng
const toAccountName = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'D').toUpperCase();

function currentMonth() {
  // Tháng hiện tại theo giờ VN, dạng YYYY-MM
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date());
}

function formatDateTime(iso) {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(iso));
}

// Gọi một API khi vào màn hình; reload() để tải lại.
function useLoad(fn, deps = []) {
  const [tick, setTick] = useState(0);
  const key = JSON.stringify([...deps, tick]);
  // state.key: lượt tải mà data/error thuộc về; khác key hiện tại nghĩa là đang tải
  const [state, setState] = useState({ key: null, data: null, error: null });
  useEffect(() => {
    let cancelled = false;
    fn()
      .then((data) => !cancelled && setState({ key, data, error: null }))
      .catch((error) => !cancelled && setState({ key, data: null, error }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const loading = state.key !== key;
  return {
    data: state.data,
    error: loading ? null : state.error,
    loading,
    reload: () => setTick((t) => t + 1),
  };
}

function Loading({ children = 'Đang tải…' }) {
  return <p className="text-[12px] text-muted">{children}</p>;
}

function ErrorBox({ error }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-xl bg-blush p-3 text-[12px] text-danger">
      {typeof error === 'string' ? error : error.message || 'Có lỗi xảy ra, bạn thử lại nhé.'}
    </p>
  );
}

function Input({ label, ...props }) {
  return (
    <label className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <input
        {...props}
        className="rounded-[10px] bg-soft p-3 text-[14px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-muted focus:ring-2 focus:ring-mauve"
      />
    </label>
  );
}

function Select({ label, options, ...props }) {
  return (
    <label className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <select
        {...props}
        className="rounded-[10px] bg-soft p-3 text-[14px] font-semibold text-ink outline-none focus:ring-2 focus:ring-mauve"
      >
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

function BankLogo({ code }) {
  const [failed, setFailed] = useState(false);
  const detail = BANK_DETAILS[code];
  return (
    <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white ring-1 ring-ink/5">
      {!failed && detail?.logo ? (
        <img
          src={detail.logo}
          alt=""
          loading="lazy"
          className="size-full object-contain p-1"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="text-[9px] font-extrabold text-brand">{code.slice(0, 4)}</span>
      )}
    </span>
  );
}

function BankSelect({ label, value, options, onChange }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const selected = options.find(([code]) => code === value) ?? options[0];

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [open]);

  return (
    <div ref={rootRef} className="relative flex min-w-0 flex-col gap-1.5">
      <Label>{label}</Label>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex h-[52px] w-full items-center gap-2 rounded-[10px] bg-soft px-3 text-left text-[14px] font-semibold text-ink outline-none focus:ring-2 focus:ring-mauve"
      >
        <BankLogo code={selected[0]} />
        <span className="min-w-0 flex-1 truncate">{selected[1]}</span>
        <span aria-hidden="true" className="text-[11px] text-muted">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div
          role="listbox"
          aria-label={label}
          className="absolute left-0 right-0 top-[76px] z-30 max-h-64 overflow-y-auto rounded-xl border border-brand/15 bg-white p-1.5 shadow-xl"
        >
          {options.map(([code, name]) => (
            <button
              key={code}
              type="button"
              role="option"
              aria-selected={code === value}
              onClick={() => {
                onChange(code);
                setOpen(false);
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-[13px] ${code === value ? 'bg-lav font-bold text-brand' : 'text-ink hover:bg-soft'}`}
            >
              <BankLogo code={code} />
              <span className="min-w-0 flex-1 truncate">{name}</span>
              <span className="text-[10px] text-muted">{code}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Danh sách lý do rủi ro: [{ code, message, evidence }]
function Reasons({ reasons }) {
  if (!reasons?.length) return null;
  return (
    <div className="flex flex-col gap-2.5">
      {reasons.map((r, i) => (
        <Card key={r.code ?? i} tone="soft" className="gap-[3px] p-[11px]">
          <p className="text-[13px] font-bold text-ink">
            {String(i + 1).padStart(2, '0')}  {r.message}
          </p>
          {r.evidence && <p className="text-[12px] text-muted">{r.evidence}</p>}
        </Card>
      ))}
    </div>
  );
}

// Nhập PIN 6 số để lấy webauthnToken (dùng thay Face ID). Chưa có PIN thì tạo trước.
function PinCard({ purpose, title = 'Xác thực bằng PIN', onToken, onCancel }) {
  const [hasPin, setHasPin] = useState(null);
  const [pin, setPinValue] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    getMe()
      .then((me) => setHasPin(me.hasPin))
      .catch(setError);
  }, []);

  async function submit(e) {
    e.preventDefault();
    if (!/^\d{6}$/.test(pin)) return setError('PIN gồm đúng 6 chữ số');
    if (hasPin === false && pin !== confirm) return setError('Hai lần nhập PIN chưa khớp');
    setBusy(true);
    setError(null);
    try {
      if (hasPin === false) {
        await setPin(pin);
        setHasPin(true);
      }
      const { webauthnToken } = await verifyPin(pin, purpose);
      await onToken(webauthnToken);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const digits = (v) => v.replace(/\D/g, '').slice(0, 6);

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl bg-lav p-4">
      <p className="text-[15px] font-bold text-ink">{title}</p>
      {hasPin === null && !error && <Loading />}
      {hasPin === false && (
        <p className="text-[12px] text-brand">Bạn chưa có PIN. Tạo PIN 6 số để dùng thay Face ID.</p>
      )}
      {hasPin !== null && (
        <>
          <Input
            label={hasPin ? 'Mã PIN' : 'PIN mới'}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            value={pin}
            onChange={(e) => setPinValue(digits(e.target.value))}
            placeholder="••••••"
          />
          {!hasPin && (
            <Input
              label="Nhập lại PIN"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={confirm}
              onChange={(e) => setConfirm(digits(e.target.value))}
              placeholder="••••••"
            />
          )}
        </>
      )}
      <ErrorBox error={error} />
      <div className="flex gap-2.5">
        <Button variant="ghost" type="button" onClick={onCancel} className="flex-1">
          Huỷ
        </Button>
        <Button type="submit" disabled={busy || pin.length !== 6} className="flex-1">
          {busy ? 'Đang xác thực…' : 'Xác nhận'}
        </Button>
      </div>
    </form>
  );
}

// Xác thực để lấy webauthnToken: ưu tiên Face ID / vân tay nếu đã đăng ký passkey,
// không thì (hoặc khi người dùng chọn) dùng PIN. Spec: Face ID là chính, PIN là dự phòng.
function VerifyCard({ purpose, title = 'Xác thực', onToken, onCancel }) {
  const [hasPasskey, setHasPasskey] = useState(null);
  const [usePin, setUsePin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    getMe()
      .then((me) => setHasPasskey(Boolean(me.hasPasskey) && canUseFaceId()))
      .catch(() => setHasPasskey(false));
  }, []);

  async function useFaceId() {
    setBusy(true);
    setError(null);
    try {
      await onToken(await faceIdToken(purpose));
    } catch (err) {
      setError(
        err.name === 'NotAllowedError'
          ? new Error('Bạn đã huỷ xác thực Face ID. Thử lại hoặc dùng PIN.')
          : err,
      );
    } finally {
      setBusy(false);
    }
  }

  if (hasPasskey === null) return <Loading />;

  if (!hasPasskey || usePin) {
    return (
      <div className="flex flex-col gap-2">
        <PinCard purpose={purpose} title={title} onToken={onToken} onCancel={onCancel} />
        {hasPasskey && (
          <button type="button" onClick={() => setUsePin(false)} className="text-[12px] font-semibold text-brand">
            Dùng Face ID thay
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-lav p-4">
      <p className="text-[15px] font-bold text-ink">{title}</p>
      <p className="text-[12px] text-brand">Xác nhận bằng Face ID hoặc vân tay trên thiết bị này.</p>
      <ErrorBox error={error} />
      <div className="flex gap-2.5">
        <Button variant="ghost" type="button" onClick={onCancel} className="flex-1">
          Huỷ
        </Button>
        <Button type="button" onClick={useFaceId} disabled={busy} className="flex-1">
          {busy ? 'Đang xác thực…' : 'Dùng Face ID'}
        </Button>
      </div>
      <button type="button" onClick={() => setUsePin(true)} className="text-[12px] font-semibold text-brand">
        Dùng PIN thay
      </button>
    </div>
  );
}

// ---- Small building blocks shared by the feature screens --------------------

function Card({ tone = 'soft', className = '', children }) {
  const tones = {
    soft: 'bg-soft',
    lav: 'bg-lav',
    brand: 'bg-mauve text-white',
    blush: 'bg-blush',
    amber: 'bg-amber',
  };
  return (
    <div className={`flex flex-col gap-1 rounded-2xl p-3.5 ${tones[tone]} ${className}`}>
      {children}
    </div>
  );
}

function Row({ left, right, rightClass = 'font-bold text-ink' }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="font-semibold text-ink">{left}</span>
      <span className={`whitespace-nowrap ${rightClass}`}>{right}</span>
    </div>
  );
}

function Progress({ value, color = 'bg-mauve' }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-[3px] bg-line">
      <div className={`h-full rounded-[3px] ${color}`} style={{ width: `${value}%` }} />
    </div>
  );
}

// Segmented control, e.g. "Tất cả | Chờ duyệt · 2 | Theo nhóm".
function Segmented({ items, active = 0, onChange }) {
  return (
    <div className="flex gap-1 rounded-2xl bg-soft p-1" role={onChange ? 'tablist' : undefined}>
      {items.map((label, i) =>
        onChange ? (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={i === active}
            onClick={() => onChange(i)}
            className={`flex-1 rounded-[9px] py-[7px] text-center text-[12px] ${
              i === active ? 'bg-mauve font-bold text-white' : 'text-muted'
            }`}
          >
            {label}
          </button>
        ) : (
          <div
            key={label}
            className={`flex-1 rounded-[9px] py-[7px] text-center text-[12px] ${
              i === active ? 'bg-mauve font-bold text-white' : 'text-muted'
            }`}
          >
            {label}
          </div>
        ),
      )}
    </div>
  );
}

// Không có onClick/type thì render <div> (để lồng được trong <Link>).
function Button({ variant = 'primary', className = '', children, onClick, type, disabled }) {
  const styles = {
    primary: 'bg-mauve text-white',
    secondary: 'bg-lav text-brand',
    ghost: 'bg-white text-brand',
    danger: 'bg-danger text-white',
  }[variant];
  const cls = `rounded-xl p-[13px] text-center text-[14px] font-bold disabled:opacity-50 ${styles} ${className}`;
  if (!onClick && !type) return <div className={cls}>{children}</div>;
  return (
    <button type={type ?? 'button'} onClick={onClick} disabled={disabled} className={cls}>
      {children}
    </button>
  );
}

function Label({ children }) {
  return <p className="text-[11px] font-semibold text-muted">{children}</p>;
}

// ---- F1 · Sổ chi tiêu tự động ----------------------------------------------

function TxCard({ tx, onCategory }) {
  const isOut = tx.type === 'out';
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  async function change(e) {
    setSaving(true);
    setError(null);
    try {
      await onCategory(tx.id, e.target.value);
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <Row
        left={tx.counterparty?.name ?? tx.note ?? 'Giao dịch'}
        right={`${isOut ? '−' : '+'}${money(tx.amount)}`}
        rightClass={`font-bold ${isOut ? 'text-ink' : 'text-ok'}`}
      />
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="truncate text-muted">
          {formatDateTime(tx.createdAt)}
          {tx.note ? ` · ${tx.note}` : ''}
        </span>
        <select
          value={tx.category}
          onChange={change}
          disabled={saving}
          aria-label="Đổi nhóm chi tiêu"
          className="shrink-0 rounded-md bg-transparent font-semibold text-brand outline-none disabled:opacity-50"
        >
          {Object.entries(CATEGORY).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </div>
      <ErrorBox error={error} />
    </Card>
  );
}

export function F1Ledger() {
  const month = currentMonth();
  const [tab, setTab] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const { data, error, loading } = useLoad(
    () => Promise.all([getTransactions(month), getMonthlyInsights(month)]),
    [month],
  );
  const [overrides, setOverrides] = useState({}); // id -> category sau khi người dùng đổi

  const txs = (data?.[0] ?? []).map((t) => (overrides[t.id] ? { ...t, category: overrides[t.id] } : t));
  const stats = data?.[1]?.stats;
  const [y, m] = month.split('-');
  const change = stats?.changeVsLastMonth;

  async function onCategory(id, category) {
    await updateTransactionCategory(id, category);
    setOverrides((o) => ({ ...o, [id]: category }));
  }

  const groups = Object.entries(
    txs
      .filter((t) => t.type === 'out')
      .reduce((acc, t) => ({ ...acc, [t.category]: (acc[t.category] ?? 0) + t.amount }), {}),
  ).sort((a, b) => b[1] - a[1]);

  return (
    <FeatureScreen title="Sổ chi tiêu" subtitle="AI ghi chép, bạn chủ động." active="wallet">
      <div className="flex flex-col gap-3.5 md:col-span-2">
      <div className="rounded-2xl bg-mauve p-4 text-white">
        <div className="flex items-center justify-between text-[11px] font-semibold">
          <span>
            THÁNG {m} / {y}
          </span>
          <span>{txs.length} giao dịch</span>
        </div>
        <p className="mt-1 text-[29px] font-bold">{stats ? money(stats.totalOut) : '—'}</p>
        <p className="mt-1 text-[12px] text-lav">
          {change == null
            ? 'Tổng chi tháng này'
            : `${change >= 0 ? '↑' : '↓'} ${Math.abs(change)}% so với tháng trước · Đã đồng bộ`}
        </p>
      </div>

      <Segmented items={['Tất cả', 'Theo nhóm']} active={tab} onChange={setTab} />

      {loading && <Loading>Đang tải giao dịch…</Loading>}
      <ErrorBox error={error} />

      {!loading && !error && tab === 0 && (
        <>
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold">Giao dịch gần đây</h2>
            {txs.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="text-[12px] font-bold"
              >
                {showAll ? 'Thu gọn' : 'Xem tất cả'}
              </button>
            )}
          </div>
          {txs.length === 0 && <Loading>Tháng này chưa có giao dịch.</Loading>}
          <div className="flex flex-col gap-2">
            {(showAll ? txs : txs.slice(0, 5)).map((tx) => (
              <TxCard key={tx.id} tx={tx} onCategory={onCategory} />
            ))}
          </div>
        </>
      )}

      {!loading && !error && tab === 1 && (
        <div className="flex flex-col gap-2.5">
          {groups.length === 0 && <Loading>Tháng này chưa có khoản chi.</Loading>}
          {groups.map(([cat, amount]) => (
            <div key={cat} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-semibold">{CATEGORY[cat] ?? cat}</span>
                <span className="font-bold">{money(amount)}</span>
              </div>
              <Progress value={Math.round((amount / groups[0][1]) * 100)} />
            </div>
          ))}
        </div>
      )}

      <div className="rounded-2xl bg-lav p-3 text-[12px] text-brand">
        ✓ AI tự phân loại giao dịch. Bạn có thể đổi nhóm bất cứ lúc nào.
      </div>
      </div>
    </FeatureScreen>
  );
}

// ---- F2 · Tổng kết bằng lời ------------------------------------------------


// ---- F2 · Tổng kết ---------------------------------------------------------


function WeekView({ data, loading }) {
  if (loading || !data) return null;
  const max = Math.max(1, ...data.days.map((d) => d.amount));
  const topIndex = data.days.reduce((best, d, i) => (d.amount > data.days[best].amount ? i : best), 0);
  const diff = data.total - data.prevTotal;
  return (
    <div className="grid gap-3.5 md:col-span-2 md:grid-cols-2 md:items-start">
      <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-2.5 rounded-2xl bg-lav p-[18px]">
        <p className="text-[10px] font-bold text-brand">
          {dm(data.start)} – {dm(data.end)}
        </p>
        <p className="text-[18px] font-bold leading-[1.35] text-ink">Bạn đã chi {money(data.total)} trong tuần này.</p>
        <p className="text-[13px] text-brand">
          {data.prevTotal > 0
            ? `${diff < 0 ? 'Ít hơn' : 'Nhiều hơn'} tuần trước ${money(Math.abs(diff))} (${Math.abs(data.changePct)}%).`
            : 'Chưa có dữ liệu tuần trước để so sánh.'}
        </p>

        {/* Biểu đồ cột theo ngày; cột cao nhất được tô đậm */}
        <div className="mt-2 flex h-[150px] items-end justify-between gap-1.5 rounded-xl bg-white p-3">
          {data.days.map((d, i) => (
            <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[8px] font-bold text-ink">
                {d.amount > 0 ? `${Math.round(d.amount / 1000)}k` : ''}
              </span>
              <div
                className={`w-full rounded-t-lg ${i === topIndex && d.amount > 0 ? 'bg-mauve' : 'bg-[#c7b8dd]'}`}
                style={{ height: `${d.amount > 0 ? Math.max(6, (d.amount / max) * 100) : 2}%` }}
              />
              <span className="text-[10px] text-muted">{d.label}</span>
            </div>
          ))}
        </div>
      </div>
      </div>

      <div className="flex flex-col gap-3.5">
      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr className="text-left text-[10px] text-muted">
            <th className="py-1 font-semibold">Ngày</th>
            <th className="py-1 text-right font-semibold">Chi</th>
            <th className="py-1 text-right font-semibold">Giao dịch</th>
          </tr>
        </thead>
        <tbody>
          {data.days.map((d) => (
            <tr key={d.date} className="border-t border-white/70">
              <td className="py-1.5 font-semibold text-ink">
                {d.label} · {dm(d.date)}
              </td>
              <td className="py-1.5 text-right font-bold text-ink">{vnd.format(d.amount)}</td>
              <td className="py-1.5 text-right text-ink">{d.count}</td>
            </tr>
          ))}
          <tr className="border-t border-brand/30 font-bold text-ink">
            <td className="py-1.5">Tổng tuần</td>
            <td className="py-1.5 text-right">{vnd.format(data.total)}</td>
            <td className="py-1.5 text-right">{data.days.reduce((s, d) => s + d.count, 0)}</td>
          </tr>
        </tbody>
      </table>
      </div>
    </div>
  );
}

function MonthView({ data, loading }) {
  if (loading || !data) return null;
  const stats = data.stats;
  const cats = stats?.byCategory ?? [];
  const max = Math.max(1, ...cats.map((c) => c.amount));
  // Nhóm giảm nhiều nhất và tăng nhiều nhất (bỏ nhóm không đổi)
  const down = cats.filter((c) => c.changePct < 0).sort((a, b) => a.changePct - b.changePct)[0];
  const up = cats.filter((c) => c.changePct > 0).sort((a, b) => b.changePct - a.changePct)[0];
  const [y, m] = stats.month.split('-');
  const overBudget = stats.budgetRemaining < 0;

  return (
    <div className="grid gap-3.5 md:col-span-2 md:grid-cols-2 md:items-start">
      <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-2.5 rounded-2xl bg-lav p-[18px]">
        <p className="text-[10px] font-bold text-brand">
          THÁNG {m} / {y}
        </p>
        <p className="whitespace-pre-line text-[15px] leading-[1.45] text-ink">{data.summary}</p>
        <div className="flex items-center justify-between text-[13px] text-brand">
          <span className="font-semibold">Tổng chi</span>
          <span className="font-bold">{money(stats.totalOut)}</span>
        </div>
        <div className="flex items-center justify-between text-[13px] text-brand">
          <span className="font-semibold">Tổng thu</span>
          <span className="font-bold">{money(stats.totalIn)}</span>
        </div>
        {stats.monthlyBudget > 0 && (
          <>
            <Progress
              value={Math.min(100, Math.round((stats.totalOut / stats.monthlyBudget) * 100))}
              color={overBudget ? 'bg-danger' : 'bg-mauve'}
            />
            <p className={`text-[11px] ${overBudget ? 'text-danger' : 'text-muted'}`}>
              {overBudget
                ? `Vượt ngân sách ${money(-stats.budgetRemaining)}`
                : `Còn ${money(stats.budgetRemaining)} / ngân sách ${money(stats.monthlyBudget)}`}
            </p>
          </>
        )}
        <div className="mt-1 flex flex-col gap-1.5">
          {cats.map((c) => (
            <div key={c.category} className="flex items-center gap-2 text-[11px]">
              <span className="w-[78px] shrink-0 font-semibold">{CATEGORY[c.category] ?? c.category}</span>
              <div className="h-2 flex-1 overflow-hidden rounded bg-white">
                <div className="h-full rounded bg-[#c7b8dd]" style={{ width: `${(c.amount / max) * 100}%` }} />
              </div>
              <span className="w-[72px] shrink-0 text-right font-bold">{vnd.format(c.amount)}</span>
            </div>
          ))}
        </div>
        {!data.aiUsed && <p className="text-[10px] text-muted">Tóm tắt dự phòng · AI chưa kết nối</p>}
      </div>
      </div>

      <div className="flex flex-col gap-3.5">
      {down && (
        <Card tone="soft">
          <p className="text-[15px] font-bold text-ok">
            ↓ {CATEGORY[down.category] ?? down.category} giảm {Math.abs(down.changePct)}%
          </p>
          <p className="text-[13px] text-muted">Tháng này chi {money(down.amount)} cho nhóm này.</p>
        </Card>
      )}
      {up && (
        <Card tone="blush">
          <p className="text-[15px] font-bold text-danger">
            ↗ {CATEGORY[up.category] ?? up.category} tăng {up.changePct}%
          </p>
          <p className="text-[13px] text-muted">Tháng này chi {money(up.amount)} cho nhóm này.</p>
        </Card>
      )}
      </div>
    </div>
  );
}

export function F2Summary() {
  const [tab, setTab] = useState(0); // 0 = tuần này, 1 = tháng này
  const thisMonth = currentMonth();
  const week = useLoad(() => (tab === 0 ? loadWeeks() : Promise.resolve(null)), [tab]);
  const monthly = useLoad(
    () => (tab === 1 ? getMonthlyInsights(thisMonth) : Promise.resolve(null)),
    [tab, thisMonth],
  );
  const active = tab === 0 ? week : monthly;

  return (
    <FeatureScreen title="Tổng kết của bạn" subtitle="Hiểu tiền của mình qua từng tuần và tháng." active="chart">
      <div className="flex flex-col gap-3.5 md:col-span-2">
        <Segmented items={['Tuần này', 'Tháng này']} active={tab} onChange={setTab} />

        {active.loading && <Loading>KHOANDA đang tổng kết…</Loading>}
        <ErrorBox error={active.error} />
      </div>

      {tab === 0 ? (
        <WeekView data={week.data} loading={week.loading} />
      ) : (
        <MonthView data={monthly.data} loading={monthly.loading} />
      )}
    </FeatureScreen>
  );
}

// ---- F3 · Ngân sách và mục tiêu -------------------------------------------


// ---- F4 · Hỏi trợ lý -------------------------------------------------------

export function F4Assistant() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // Mốc cuối đoạn hội thoại: tự cuộn tới đây khi có tin nhắn mới (cả mobile lẫn desktop)
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading, error]);

  async function sendMessage(event, suggestedMessage) {
    event?.preventDefault();
    const message = (suggestedMessage ?? input).trim();
    if (!message || loading) return;

    const history = messages.map(({ role, content }) => ({ role, content }));
    setMessages((current) => [...current, { role: 'user', content: message }]);
    setInput('');
    setError('');
    setLoading(true);

    try {
      const result = await chatAssistant(message, history);
      setMessages((current) => [
        ...current,
        { role: 'assistant', content: result.reply, aiUsed: result.aiUsed },
      ]);
    } catch (err) {
      setError(err.message || 'Không gửi được câu hỏi. Bạn thử lại nhé.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <FeatureScreen title="Hỏi trợ lý" subtitle="KHOANDA · Dựa trên dữ liệu của bạn" active="home">
      <div className="flex flex-1 flex-col gap-2.5 md:col-span-2 md:min-h-[calc(100vh-260px)]">
        <Card tone="lav" className="text-[12px] text-brand">
          ✧ Tôi có thể giúp bạn hiểu chi tiêu, lập kế hoạch và nhận diện dấu hiệu rủi ro.
        </Card>
        {messages.length === 0 && (
          <button
            type="button"
            onClick={(event) => sendMessage(event, 'Tháng này tiền ăn của mình bao nhiêu?')}
            className="self-end rounded-xl bg-lav p-[13px] text-left text-[13px] font-bold text-brand"
          >
            Tháng này tiền ăn của mình bao nhiêu?
          </button>
        )}

        {messages.map((message, index) => (
          <div
            key={`${message.role}-${index}`}
            className={`max-w-[92%] rounded-2xl p-3.5 text-[14px] md:max-w-[60%] ${
              message.role === 'user'
                ? 'self-end bg-mauve font-semibold text-white'
                : 'self-start bg-lav text-ink'
            }`}
          >
            {message.role === 'assistant' && (
              <p className="mb-1 text-[11px] font-bold text-brand">✧ KHOANDA</p>
            )}
            <p className="whitespace-pre-wrap">{message.content}</p>
            {message.role === 'assistant' && message.aiUsed === false && (
              <p className="mt-2 text-[10px] text-muted">Câu trả lời dự phòng · AI chưa kết nối</p>
            )}
          </div>
        ))}

        {loading && <p className="self-start text-[12px] text-muted">KHOANDA đang trả lời…</p>}
        {error && (
          <p role="alert" className="rounded-xl bg-blush p-3 text-[12px] text-danger">
            {error}
          </p>
        )}
        {/* scroll-mb: chừa chỗ cho thanh nhập câu hỏi đang dính đáy, để tin cuối không bị che */}
        <div ref={endRef} aria-hidden="true" className="scroll-mb-40" />

        <div className="sticky bottom-0 mt-auto flex flex-col gap-1.5 bg-white pb-1 md:bottom-12">
        <form onSubmit={sendMessage} className="flex items-center gap-2 rounded-2xl bg-soft p-2">
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            disabled={loading}
            maxLength={1000}
            aria-label="Câu hỏi cho KHOANDA"
            placeholder="Hỏi KHOANDA điều bạn muốn…"
            className="min-w-0 flex-1 bg-transparent p-2 text-[13px] text-ink outline-none placeholder:text-muted disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Gửi câu hỏi"
            className="rounded-xl bg-mauve px-4 py-2 text-[14px] font-bold text-white disabled:opacity-50"
          >
            {loading ? '…' : '↑'}
          </button>
        </form>
        <p className="text-[10px] text-muted">AI có thể nhầm. Hãy kiểm tra trước khi quyết định.</p>
        </div>
      </div>
    </FeatureScreen>
  );
}

// ---- F5 · Kiểm trước khi chuyển -------------------------------------------

const EMPTY_TRANSFER = { account: '', bank: 'VCB', name: '', amount: '', note: '', sourceUrl: '' };

// Điền sẵn form từ tham số URL (khi đi từ quét QR): /f/5?account=...&bank=...&name=...&amount=...&note=...
function prefillForm(sp) {
  const v = { ...EMPTY_TRANSFER };
  if (sp.get('account')) v.account = sp.get('account');
  if (BANKS.includes(sp.get('bank'))) v.bank = sp.get('bank');
  if (sp.get('name')) v.name = sp.get('name');
  if (sp.get('amount')) v.amount = sp.get('amount');
  if (sp.get('note')) v.note = sp.get('note');
  return v;
}
const HOLD_OPTIONS = [
  [1, '1 giờ'],
  [24, '24 giờ'],
  [72, '3 ngày'],
  [168, '7 ngày'],
];

// Thời điểm hiện tại, cập nhật mỗi giây (dùng cho đếm ngược).
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const CONFIRM_AUTO_MS = 5000; // popup tự tắt và kiểm tra tiếp sau 3 giây

// Popup nhỏ "KHOAN ĐÃ" nhắc kiểm tra người nhận trước khi gọi /transfers/check.
// Tự tắt sau 3s rồi kiểm tra tiếp; bấm vào popup để tắt sớm.
function KhoanDaPopup({ onDone }) {
  // Giữ onDone mới nhất cho setTimeout mà không phải khởi động lại đồng hồ
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const id = setTimeout(() => doneRef.current(), CONFIRM_AUTO_MS);
    return () => clearTimeout(id);
  }, []);

  return (
    <div className="pointer-events-none absolute inset-x-0 top-[52px] z-20 flex justify-center px-4">
      <button
        type="button"
        role="alert"
        onClick={() => doneRef.current()}
        className="pointer-events-auto relative w-full overflow-hidden rounded-2xl border border-white/30 bg-danger/80 px-4 py-3.5 text-left shadow-lg backdrop-blur-sm"
      >
        <p className="text-[13px] leading-[1.45] text-white">
          <span className="font-bold">KHOAN ĐÃ: </span>
          Bạn hãy kiểm tra kỹ trước khi chuyển tiền tránh mất tiền của mình bạn nhé !
        </p>
        {/* Thanh đếm ngược 3 giây */}
        <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
          <div
            className="h-full bg-white/80"
            style={{ animation: `confirm-countdown ${CONFIRM_AUTO_MS}ms linear forwards` }}
          />
        </div>
      </button>
    </div>
  );
}

export function F5PreTransfer() {
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState(() => prefillForm(searchParams));
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState(null); // RiskResult từ /transfers/check
  const [done, setDone] = useState(null); // kết quả sau khi chọn send | vault | cancel
  const [step, setStep] = useState('form'); // form | result | pin
  const [holdHours, setHoldHours] = useState(24);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [accountLookup, setAccountLookup] = useState(null);
  const now = useNow();
  // unlockAt: mốc được bấm "Vẫn chuyển", tính lúc nhận kết quả từ unlockAfterSeconds
  const left = result?.unlockAt ? Math.max(0, Math.ceil((result.unlockAt - now) / 1000)) : 0;

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const amount = Number(form.amount.replace(/\D/g, ''));
  const isKhoandaAccount = form.bank === 'KHOANDA';

  useEffect(() => {
    if (form.bank !== 'KHOANDA') return undefined;

    const account = form.account.trim();
    if (!/^\d{10}$/.test(account)) return undefined;

    let active = true;
    const timer = setTimeout(async () => {
      setAccountLookup({ account, loading: true });
      try {
        const recipient = await lookupInternalAccount(account);
        if (!active) return;
        setForm((f) => (f.account.trim() === account ? { ...f, name: recipient.name } : f));
        setAccountLookup({ account, name: recipient.name });
      } catch (err) {
        if (active) setAccountLookup({ account, error: err.message });
      }
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [form.account, form.bank]);

  // Bấm "Kiểm tra giao dịch": hiện popup "KHOAN ĐÃ" 3s trước, chưa gọi API
  function openConfirm(e) {
    e.preventDefault();
    setError(null);
    setConfirming(true);
  }

  async function check() {
    setBusy(true);
    setError(null);
    try {
      const res = await checkTransfer({
        recipient: { account: form.account.trim(), bank: form.bank, name: toAccountName(form.name.trim()) },
        amount,
        ...(form.note.trim() ? { note: form.note.trim() } : {}),
        ...(form.sourceUrl.trim() ? { sourceUrl: form.sourceUrl.trim() } : {}),
      });
      setResult({ ...res, unlockAt: Date.now() + (res.unlockAfterSeconds ?? 0) * 1000 });
      saveLastCheck({
        recipient: { account: form.account.trim(), bank: form.bank, name: form.name.trim() },
        amount,
        note: form.note.trim(),
        result: res,
        at: Date.now(),
      });
      setStep('result');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  // Popup tắt (hết 3s hoặc bấm vào) thì kiểm tra tiếp
  function onPopupDone() {
    setConfirming(false);
    check();
  }

  async function act(action, webauthnToken) {
    setBusy(true);
    setError(null);
    try {
      const res = await actOnTransfer({
        checkId: result.checkId,
        action,
        ...(action === 'vault' ? { holdHours, webauthnToken } : {}),
      });
      setDone(res);
      // Ghi lại kết quả xử lý để F6 biết giao dịch này đã xong
      const last = readLastCheck();
      if (last) saveLastCheck({ ...last, outcome: res.status });
    } catch (err) {
      setError(err);
      // Lượt kiểm tra hết hạn / đã dùng: phải kiểm tra lại
      if (err.code === 'CHECK_EXPIRED' || err.code === 'CHECK_ALREADY_USED') setStep('form');
      else setStep('result');
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setForm(EMPTY_TRANSFER);
    setResult(null);
    setDone(null);
    setStep('form');
    setError(null);
  }

  const risk = result ? RISK[result.level] ?? RISK.medium : null;

  return (
    <FeatureScreen
      title="Kiểm trước khi chuyển"
      subtitle="Dừng một nhịp, kiểm tra an tâm."
      active="shield"
      overlay={confirming && <KhoanDaPopup onDone={onPopupDone} />}
    >
      {done ? (
        <div className="flex flex-col gap-2 rounded-2xl bg-lav p-4">
          <p className="text-[21px] font-bold text-ink">
            {done.status === 'sent' && '✓ Đã chuyển tiền'}
            {done.status === 'vaulted' && '✓ Đã gửi nhờ vào két'}
            {done.status === 'cancelled' && 'Đã huỷ giao dịch'}
          </p>
          <p className="text-[13px] text-muted">
            {done.status === 'sent' && `${money(amount)} → ${toAccountName(form.name.trim())}. KHOANDA sẽ nhắc lại bạn sau ít phút.`}
            {done.status === 'vaulted' &&
              'Tiền đang nằm trong két, chưa đến tay người nhận. Bạn có thể lấy lại về ví bất cứ lúc nào.'}
            {done.status === 'cancelled' && 'Không có khoản tiền nào bị trừ.'}
          </p>
          {done.status === 'vaulted' && (
            <Link to="/f/10" className="block">
              <Button>Xem két an toàn</Button>
            </Link>
          )}
          <Button variant="ghost" onClick={reset}>
            Kiểm tra giao dịch khác
          </Button>
        </div>
      ) : (
        <>
        <form onSubmit={openConfirm} className={`flex flex-col gap-3.5 ${step !== 'form' ? 'hidden md:flex' : ''}`}>
          <fieldset disabled={step !== 'form'} className="contents">
          <div className="flex flex-col gap-1">
            <p className="text-[21px] font-bold text-ink">Kiểm tra trước một bước</p>
            <p className="text-[13px] text-muted">
              Đối chiếu người nhận và trang bán hàng trước khi bạn xác nhận chuyển tiền.
            </p>
          </div>
          <Input
            label="Số tài khoản"
            required
            inputMode="numeric"
            value={form.account}
            onChange={(e) =>
              {
                setAccountLookup(null);
                setForm((f) => ({
                  ...f,
                  account: e.target.value,
                  ...(isKhoandaAccount ? { name: '' } : {}),
                }));
              }
            }
            placeholder={isKhoandaAccount ? '8868000001' : '0123456789'}
          />
          <div className="grid grid-cols-2 gap-2.5">
            <BankSelect
              label="Ngân hàng"
              value={form.bank}
              onChange={(bank) => {
                setAccountLookup(null);
                setForm((f) => ({ ...f, bank, name: '' }));
              }}
              options={[
                ...BANKS.map((bank) => [bank, BANK_DETAILS[bank].name]),
                ['KHOANDA', BANK_DETAILS.KHOANDA.name],
              ]}
            />
            <Input
              label="Tên người nhận"
              required
              value={form.name}
              readOnly={isKhoandaAccount}
              onChange={(e) => setForm((f) => ({ ...f, name: toAccountName(e.target.value) }))}
              placeholder={isKhoandaAccount ? 'Tên sẽ hiện sau khi tra cứu' : 'NGUYEN VAN A'}
            />
          </div>
          {isKhoandaAccount && (
            <p className={`-mt-2 text-[11px] ${accountLookup?.error ? 'text-danger' : 'text-muted'}`}>
              {/^\d{10}$/.test(form.account.trim()) && accountLookup?.account !== form.account.trim() && 'Đang tra cứu tài khoản KHOANDA…'}
              {accountLookup?.account === form.account.trim() && accountLookup.loading && 'Đang tra cứu tài khoản KHOANDA…'}
              {accountLookup?.account === form.account.trim() && accountLookup.name && `Đã tìm thấy: ${accountLookup.name} (${form.account.trim()})`}
              {accountLookup?.account === form.account.trim() && accountLookup.error}
            </p>
          )}
          <Input
            label="Số tiền (đ)"
            required
            inputMode="numeric"
            value={amount ? vnd.format(amount) : ''}
            onChange={set('amount')}
            placeholder="10.000.000"
          />
          <Input label="Nội dung (không bắt buộc)" value={form.note} onChange={set('note')} placeholder="tien hang" />
          <Input
            label="Trang bán hàng (không bắt buộc)"
            value={form.sourceUrl}
            onChange={set('sourceUrl')}
            placeholder="https://..."
          />
          {step === 'form' && <ErrorBox error={error} />}
          </fieldset>
          {step === 'form' && (
          <Button type="submit" disabled={busy || confirming || !amount || !form.account || !form.name}>
            {busy ? 'Đang kiểm tra…' : 'Kiểm tra giao dịch'}
          </Button>
          )}
          <p className="text-[11px] text-muted">
            Chưa chuyển tiền ở bước này. Kết quả chỉ hỗ trợ đánh giá rủi ro, không bảo đảm an toàn.
          </p>
        </form>
        {step !== 'form' && (
        <div className="flex flex-col gap-3.5">
          <div className={`flex flex-col gap-1.5 rounded-2xl p-4 ${risk.box}`}>
            <div className="flex items-center justify-between">
              <p className={`text-[11px] font-bold ${risk.tone}`}>{risk.label}</p>
              <p className={`text-[11px] font-bold ${risk.tone}`}>{result.riskScore}/100</p>
            </div>
            <p className="text-[23px] font-bold text-ink">{risk.title}</p>
            <p className={`text-[14px] font-bold ${risk.tone}`}>
              {money(amount)} → {toAccountName(form.name.trim())}
            </p>
            <p className="text-[11px] text-muted">
              {form.bank} · {form.account}
            </p>
          </div>

          {result.explanation && <p className="text-[14px] leading-[1.45] text-ink">{result.explanation}</p>}
          {result.scamMatch && (
            <Card tone="blush" className="p-3">
              <p className="text-[12px] font-bold text-danger">Giống kịch bản: {result.scamMatch.title}</p>
              {result.scamMatch.source && (
                <p className="text-[11px] text-muted">Nguồn: {result.scamMatch.source}</p>
              )}
            </Card>
          )}
          {result.linkCheck && result.linkCheck.level !== 'low' && (
            <Card tone="blush" className="flex flex-col gap-1.5 p-3">
              <p className="text-[12px] font-bold text-danger">⚠️ Cảnh báo link!</p>
              <p className="break-all text-[12px] text-muted">
                {result.linkCheck.host ?? result.linkCheck.finalUrl}
              </p>
              {result.linkCheck.isApk && (
                <p className="text-[12px] font-bold text-danger">Link tải file cài đặt ứng dụng (APK)</p>
              )}
              {!result.linkCheck.reachable && (
                <p className="text-[12px] text-muted">Không mở được trang để kiểm tra nội dung.</p>
              )}
              {result.linkCheck.explanation && (
                <p className="text-[13px] leading-[1.45] text-ink">{result.linkCheck.explanation}</p>
              )}
              <Reasons reasons={result.linkCheck.reasons?.filter((r) => r.evidence)} />
            </Card>
          )}
          {result.reasons?.length > 0 && (
            <p className="text-[16px] font-bold text-ink">Vì sao khác với thói quen của bạn?</p>
          )}
          <Reasons reasons={result.reasons} />

          <ErrorBox error={error} />

          {step === 'pin' ? (
            <>
              <Select
                label="Giữ trong két bao lâu?"
                value={holdHours}
                onChange={(e) => setHoldHours(Number(e.target.value))}
                options={HOLD_OPTIONS}
              />
              <VerifyCard
                purpose="vault_deposit"
                title="Xác thực để gửi vào két"
                onToken={(token) => act('vault', token)}
                onCancel={() => setStep('result')}
              />
            </>
          ) : (
            <>
              {result.level !== 'low' && (
                <Button onClick={() => setStep('pin')} disabled={busy}>
                  Gửi nhờ vào két
                </Button>
              )}
              <Button
                variant={result.level === 'low' ? 'primary' : 'secondary'}
                onClick={() => act('send')}
                disabled={busy || left > 0}
              >
                {left > 0 ? `Vẫn chuyển (chờ ${left}s)` : result.level === 'low' ? 'Chuyển tiền' : 'Tôi vẫn muốn chuyển'}
              </Button>
              <button
                type="button"
                onClick={() => act('cancel')}
                disabled={busy}
                className="text-[13px] font-semibold text-muted disabled:opacity-50"
              >
                Huỷ giao dịch
              </button>
            </>
          )}
        </div>
        )}
        </>
      )}
    </FeatureScreen>
  );
}

// ---- F6 · Phát hiện bất thường --------------------------------------------


// ---- F7 · Kiểm nhanh -------------------------------------------------------

const LINK_RISK = {
  high: { label: '! NHIỀU DẤU HIỆU RỦI RO', title: 'Đừng nhập thông tin ở trang này', box: 'bg-blush', tone: 'text-danger' },
  medium: { label: '! CÓ DẤU HIỆU ĐÁNG NGỜ', title: 'Cẩn thận với trang này', box: 'bg-amber', tone: 'text-amber-ink' },
  low: { label: '✓ CHƯA THẤY DẤU HIỆU XẤU', title: 'Trang có vẻ bình thường', box: 'bg-lav', tone: 'text-ok' },
};

export function F7QuickCheck() {
  const [url, setUrl] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [showDetail, setShowDetail] = useState(false);
  // Ảnh: OCR ngay trong trình duyệt (Tesseract.js), rồi gửi chữ lên /quick-check
  const [imgBusy, setImgBusy] = useState(false);
  const [imgStatus, setImgStatus] = useState('');
  const [imgResult, setImgResult] = useState(null);
  const [imgError, setImgError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    setShowDetail(false);
    try {
      setResult(await checkLink(url.trim()));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function onPickImage(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    setImgResult(null);
    setImgError(null);
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setImgError(new Error('Chỉ nhận ảnh PNG, JPEG hoặc WebP.'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setImgError(new Error('Ảnh tối đa 5 MB.'));
      return;
    }
    setImgBusy(true);
    try {
      setImgStatus('Đang đọc chữ trong ảnh…');
      // Tải Tesseract khi cần, không nặng trang lúc mở
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('vie');
      let text;
      try {
        const { data } = await worker.recognize(file);
        text = data.text.trim();
      } finally {
        await worker.terminate();
      }
      if (!text) throw new Error('Không đọc được chữ trong ảnh. Thử ảnh rõ hơn.');
      setImgStatus('Đang phân tích nội dung…');
      const form = new FormData();
      form.append('ocrText', text);
      setImgResult(await uploadQuickCheck(form));
    } catch (err) {
      setImgError(err);
    } finally {
      setImgBusy(false);
      setImgStatus('');
    }
  }

  const risk = result ? LINK_RISK[result.level] ?? LINK_RISK.medium : null;
  const imgRisk = imgResult ? LINK_RISK[imgResult.level] ?? LINK_RISK.medium : null;

  return (
    <FeatureScreen title="Kiểm nhanh" subtitle="Kiểm chứng trước khi tin." active="shield">
      <div className="flex flex-col gap-1 md:col-span-2">
        <p className="text-[21px] font-bold text-ink">Có gì khiến bạn băn khoăn?</p>
        <p className="text-[13px] text-muted">Dán link hoặc tải ảnh lời mời, quảng cáo hay trang bán hàng.</p>
      </div>

      {/* Cột trái: nhập link và ảnh. Cột phải: kết quả kiểm tra (trên desktop). */}
      <div className="flex flex-col gap-3.5">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Input
          label="Link cần kiểm tra"
          type="text"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://bit.ly/..."
        />
        <Button type="submit" disabled={busy || url.trim().length < 4}>
          {busy ? 'Đang mở link và phân tích…' : 'Kiểm tra link'}
        </Button>
      </form>

      <label
        className={`flex cursor-pointer flex-col gap-1 rounded-2xl bg-lav p-3.5 ${imgBusy ? 'opacity-60' : ''}`}
      >
        <div className="flex items-center justify-between text-[14px] font-semibold text-brand">
          <span>↑ Hoặc tải ảnh lời mời, quảng cáo</span>
          <span className="font-bold">+</span>
        </div>
        <p className="text-[10px] text-muted">{imgStatus || 'JPG, PNG, WebP · Tối đa 5 MB'}</p>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          disabled={imgBusy}
          onChange={onPickImage}
        />
      </label>
      <ErrorBox error={imgError} />
      <p className="text-[10px] text-muted">
        Đánh giá từ nội dung bạn cung cấp, không phải kết luận pháp lý.
      </p>
      </div>

      <div className="flex flex-col gap-2 md:self-start">
      {imgResult && (
        <div className={`flex flex-col gap-2 rounded-2xl p-4 ${imgRisk.box}`}>
          <div className={`flex items-center justify-between text-[10px] font-semibold ${imgRisk.tone}`}>
            <span>{imgRisk.label}</span>
            <span className="font-bold">{imgResult.riskScore}/100</span>
          </div>
          <p className="text-[21px] font-bold text-ink">{imgRisk.title}</p>
          <p className="text-[14px] text-ink">{imgResult.explanation}</p>
          {imgResult.reasons?.map((r, i) => (
            <p key={r.code ?? i} className={`text-[12px] ${imgRisk.tone}`}>
              • {r.message}
            </p>
          ))}
          {imgResult.scamMatch && (
            <p className="text-[13px] font-bold text-ink">Giống kịch bản: {imgResult.scamMatch.title}</p>
          )}
        </div>
      )}

      <ErrorBox error={error} />

      {result && (
        <div className={`flex flex-col gap-2 rounded-2xl p-4 ${risk.box}`}>
          <div className={`flex items-center justify-between text-[10px] font-semibold ${risk.tone}`}>
            <span>{risk.label}</span>
            <span className="font-bold">
              {result.reasons?.length ?? 0} dấu hiệu · {result.riskScore}/100
            </span>
          </div>
          <p className="text-[21px] font-bold text-ink">{risk.title}</p>
          <p className="break-all text-[11px] text-muted">
            {result.host ?? result.finalUrl}
            {result.title ? ` · ${result.title}` : ''}
          </p>
          <p className="text-[14px] text-ink">{result.explanation}</p>
          {result.reasons?.map((r, i) => (
            <p key={r.code ?? i} className={`text-[12px] ${risk.tone}`}>
              • {r.message}
            </p>
          ))}
          {result.scamMatch && (
            <p className="text-[13px] font-bold text-ink">Giống kịch bản: {result.scamMatch.title}</p>
          )}
        </div>
      )}

      {result && (
        <button
          type="button"
          onClick={() => setShowDetail((v) => !v)}
          className="flex items-center justify-between text-[13px] font-semibold text-brand"
        >
          <span>{showDetail ? 'Ẩn phân tích chi tiết' : 'Xem phân tích chi tiết'}</span>
          <span className="font-bold">{showDetail ? '↑' : '→'}</span>
        </button>
      )}
      {result && showDetail && (
        <Card tone="soft" className="gap-1.5 text-[12px]">
          {result.summary && <p className="text-ink">{result.summary}</p>}
          <p className="break-all text-muted">Trang cuối: {result.finalUrl}</p>
          {result.hops?.length > 1 && <p className="text-muted">Chuyển hướng qua {result.hops.length - 1} bước</p>}
          {result.isApk && <p className="font-bold text-danger">Link tải file cài đặt ứng dụng (APK)</p>}
          {!result.reachable && <p className="text-muted">Không mở được trang{result.error ? `: ${result.error}` : ''}</p>}
          <Reasons reasons={result.reasons?.filter((r) => r.evidence)} />
        </Card>
      )}

      </div>
    </FeatureScreen>
  );
}

// ---- F8 · Hỗ trợ khi bị lừa -----------------------------------------------

export function F8ScamSupport() {
  const guides = useLoad(getScamGuide);
  const list = Array.isArray(guides.data) ? guides.data : [];
  const [type, setType] = useState('general');
  const guide = list.find((g) => g.type === type) ?? list[0];

  const [account, setAccount] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [report, setReport] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setReport(await createReport({ recipientAccount: account.trim(), description: description.trim() }));
      setAccount('');
      setDescription('');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <FeatureScreen title="Hỗ trợ khi bị lừa" subtitle="Bình tĩnh, tôi sẽ đồng hành cùng bạn." active="shield">
      <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-2.5 rounded-2xl bg-blush p-4">
        <p className="text-[22px] font-bold text-ink">Bạn không có lỗi khi bị lừa.</p>
        <p className="text-[14px] text-danger">
          Đừng chuyển thêm tiền. Không trả “phí lấy lại tiền” cho bất kỳ ai.
        </p>
        <p className="text-[12px] text-muted">Gọi số tổng đài in ở mặt sau thẻ ngân hàng của bạn.</p>
      </div>

      {guides.loading && <Loading>Đang tải hướng dẫn…</Loading>}
      <ErrorBox error={guides.error} />

      {list.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {list.map((g) => (
            <button
              key={g.type}
              type="button"
              onClick={() => setType(g.type)}
              aria-pressed={g.type === guide?.type}
              className={`rounded-full px-3 py-1.5 text-[11px] font-semibold ${
                g.type === guide?.type ? 'bg-mauve text-white' : 'bg-soft text-muted'
              }`}
            >
              {g.type === 'general' ? 'Chung' : g.title}
            </button>
          ))}
        </div>
      )}

      {guide && (
        <div className="flex flex-col gap-2">
          <p className="text-[15px] font-bold text-ink">{guide.title}</p>
          {guide.steps.map((s, i) => (
            <Card key={s} tone="soft" className="gap-1 p-3">
              <p className="text-[13px] text-ink">
                <span className="font-bold">{i + 1}  </span>
                {s}
              </p>
            </Card>
          ))}
          {guide.warnings?.map((w) => (
            <p key={w} className="text-[12px] font-semibold text-danger">
              ! {w}
            </p>
          ))}
          {guide.source && <p className="text-[10px] text-muted">Nguồn: {guide.source}</p>}
        </div>
      )}
      </div>

      <div className="flex flex-col gap-3.5">
      <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl bg-lav p-3.5">
        <p className="text-[14px] font-semibold text-ink">Báo cáo tài khoản lừa đảo</p>
        <Input
          label="Số tài khoản nhận tiền"
          required
          value={account}
          onChange={(e) => setAccount(e.target.value)}
          placeholder="0987654321"
        />
        <label className="flex flex-col gap-1.5">
          <Label>Chuyện gì đã xảy ra? (tối thiểu 10 ký tự)</Label>
          <textarea
            required
            rows={3}
            maxLength={1000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Bị dụ làm nhiệm vụ, nạp 2 triệu không rút được…"
            className="rounded-[10px] bg-white p-3 text-[13px] text-ink outline-none placeholder:text-muted focus:ring-2 focus:ring-mauve"
          />
        </label>
        <ErrorBox error={error} />
        {report && (
          <p role="status" className="rounded-xl bg-white p-3 text-[12px] text-ok">
            ✓ Đã ghi nhận báo cáo tài khoản {report.recipientAccount}. Hiện có {report.reportCount} người
            báo cáo tài khoản này.
          </p>
        )}
        <Button type="submit" disabled={busy || account.trim().length < 6 || description.trim().length < 10}>
          {busy ? 'Đang gửi…' : 'Gửi báo cáo'}
        </Button>
      </form>
      <p className="text-[10px] text-muted">
        KHOANDA không thể cam kết thu hồi tiền. Thông tin cá nhân không được công khai.
      </p>
      </div>
    </FeatureScreen>
  );
}

// ---- F9 · Chế độ dùng thử --------------------------------------------------

export function F9DemoMode() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  // Vào phiên dùng thử: bỏ đăng nhập (nếu có), tạo tài khoản mẫu, rồi sang `target`
  async function startDemo(target = '/home') {
    setBusy(true);
    setError(null);
    try {
      clearSession();
      await getDemoSession();
      navigate(target);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  // Mỗi kịch bản mở màn kiểm trước khi chuyển với người nhận mẫu đã điền sẵn.
  // Người nhận đầu tư và nhiệm vụ trùng với dữ liệu mẫu của backend (có báo cáo, có lịch sử chuyển).
  const scenarios = [
    {
      title: '01  Đầu tư lợi nhuận cao',
      desc: 'Lãi 30%/tháng, hứa rút tiền bất cứ lúc nào.',
      params: { account: '1903456789', bank: 'TCB', name: 'CONG TY DAU TU AN PHAT', amount: '5000000', note: 'dau tu lai 30%' },
    },
    {
      title: '02  Làm nhiệm vụ nhận hoa hồng',
      desc: 'Nạp tiền để mở khóa nhiệm vụ tiếp theo.',
      params: { account: '0987654321', bank: 'MB', name: 'TRAN THI B', amount: '8000000', note: 'nap nhiem vu hoa hong' },
    },
    {
      title: '03  Shop giả, giá rẻ bất ngờ',
      desc: 'Chuyển khoản đặt cọc vào tài khoản cá nhân.',
      params: { account: '0358124967', bank: 'VCB', name: 'SHOP GIA RE', amount: '2000000', note: 'dat coc don hang' },
    },
  ];
  return (
    <FeatureScreen title="Trải nghiệm dùng thử" subtitle="Khám phá an toàn, không dùng tiền thật." active="home">
      <div className="flex flex-col gap-3.5 md:col-span-2">
      <div className="relative flex flex-col gap-1.5 overflow-hidden rounded-2xl bg-mauve p-4 text-white md:gap-3 md:rounded-3xl md:bg-lav md:p-10 md:text-[#694c9f]">
        {/* Hoạ tiết đám mây như hero landing page (chỉ desktop) */}
        <img
          src={blob}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -left-[120px] -top-[100px] hidden w-[420px] max-w-none md:block"
        />
        <img
          src={blob}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-[120px] -right-[100px] hidden w-[420px] max-w-none rotate-180 md:block"
        />
        <div className="relative flex flex-col gap-1.5 md:gap-3">
          <p className="text-[10px] font-bold text-[#e8dff4] md:text-[13px] md:text-mauve">CHỈ LÀ MÔ PHỎNG</p>
          <p className="text-[23px] font-bold md:text-[44px] md:leading-[1.1] md:tracking-[-0.9px]">Thử trước, an tâm hơn.</p>
          <p className="text-[13px] md:text-[16px] md:text-muted">3 tháng giao dịch mẫu · 04–06/2026</p>
          <div className="mt-1 flex gap-2.5 text-[18px] font-bold md:mt-4 md:gap-12 md:text-[24px]">
            <p className="flex-1 md:flex-none">144 giao dịch</p>
            <p className="flex-1 md:flex-none">0 đ tiền thật</p>
          </div>
          {/* Nút CTA nằm trong hero trên desktop */}
          <div className="hidden md:mt-6 md:block">
            <Button onClick={startDemo} disabled={busy} className="md:inline-block md:w-auto md:px-7 md:py-3.5 md:text-[16px] md:shadow-[0_8px_20px_rgba(105,81,143,0.25)]">
              {busy ? 'Đang mở…' : 'Bắt đầu dùng thử'}
            </Button>
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-lav p-3 text-[12px] text-brand">
        Không cần liên kết ngân hàng. Mọi thao tác trong chế độ này đều không phát sinh tiền thật.
      </div>
      <ErrorBox error={error} />
      <Button onClick={startDemo} disabled={busy} className="md:hidden">
        {busy ? 'Đang mở…' : 'Bắt đầu dùng thử'}
      </Button>
      <div className="flex items-center justify-between text-[12px] font-semibold text-brand">
        <span>Đặt lại dữ liệu mẫu</span>
        <span className="font-bold">↺</span>
      </div>
      </div>

      <div className="flex flex-col gap-3.5 md:col-span-2">
      <div className="flex items-center justify-between text-[14px]">
        <span className="font-semibold">Chọn tình huống để thử</span>
        <span className="font-bold">3 kịch bản</span>
      </div>
      <div className="flex flex-col gap-2.5 md:grid md:grid-cols-3 md:gap-6">
        {scenarios.map(({ title, desc, params }) => (
          <button
            key={title}
            type="button"
            disabled={busy}
            onClick={() => startDemo(`/f/5?${new URLSearchParams(params).toString()}`)}
            className="text-left disabled:opacity-50 md:flex md:flex-col"
          >
            <Card tone="soft" className="gap-1 p-3.5 md:h-full md:flex-1 md:gap-3 md:rounded-2xl md:border md:border-line md:p-8">
              <div className="flex items-center justify-between text-[14px] font-semibold text-ink md:text-[19px] md:font-bold">
                <span>{title}</span>
                <span className="font-bold">→</span>
              </div>
              <p className="text-[12px] text-muted md:text-[15px] md:leading-[1.6]">{desc}</p>
            </Card>
          </button>
        ))}
      </div>
      </div>
    </FeatureScreen>
  );
}

// ---- F10 · Két an toàn -----------------------------------------------------

const VAULT_STATUS = {
  holding: 'Đang giữ',
  released_wallet: 'Đã trả về ví',
  released_recipient: 'Đã chuyển cho người nhận',
};

function VaultItem({ item, onRelease }) {
  const [target, setTarget] = useState(null); // wallet | recipient khi đang nhập PIN
  const [error, setError] = useState(null);
  const now = useNow();
  const holding = item.status === 'holding';
  const unlocked = new Date(item.holdUntil).getTime() <= now;
  // Chuyển cho người nhận chỉ được sau holdUntil (backend trả VAULT_LOCKED nếu sớm hơn).
  // Nút vẫn hiện nhưng khoá, kèm mốc mở, để người dùng biết vì sao.
  const canForward = holding && item.origin === 'transfer' && item.recipient;

  async function release(token) {
    setError(null);
    try {
      await onRelease(item.id, target, token);
      setTarget(null);
    } catch (err) {
      setError(err);
      setTarget(null);
    }
  }

  return (
    <Card tone={holding ? 'lav' : 'soft'} className="gap-1.5 p-4">
      <div className="flex items-center justify-between text-[14px] font-semibold text-ink">
        <span>
          {item.origin === 'transfer' && item.recipient ? `Chờ chuyển → ${item.recipient.name}` : 'Tự gửi vào két'}
        </span>
        <span className="font-bold">{money(item.amount)}</span>
      </div>
      <p className="text-[12px] text-brand">
        {VAULT_STATUS[item.status] ?? item.status}
        {holding && ` · ${unlocked ? 'Đã hết thời gian chờ' : `Giữ đến ${formatDateTime(item.holdUntil)}`}`}
      </p>
      {item.recipient && (
        <p className="text-[11px] text-muted">
          {item.recipient.bank} · {item.recipient.account}
        </p>
      )}
      {item.latestAlert && (
        <p className="rounded-lg bg-blush p-2 text-[11px] font-semibold text-danger">! {item.latestAlert}</p>
      )}
      <ErrorBox error={error} />
      {holding && !target && (
        <div className="mt-1 flex gap-2">
          <Button variant="ghost" className="flex-1 py-2.5 text-[13px]" onClick={() => setTarget('wallet')}>
            Lấy về ví
          </Button>
          {canForward && (
            <Button
              variant="secondary"
              disabled={!unlocked}
              className="flex-1 py-2.5 text-[13px]"
              onClick={() => setTarget('recipient')}
            >
              {unlocked ? 'Chuyển tiếp' : `Mở lúc ${formatDateTime(item.holdUntil)}`}
            </Button>
          )}
        </div>
      )}
      {target && (
        <VerifyCard
          purpose="vault_release"
          title={target === 'wallet' ? 'Xác thực để lấy về ví' : 'Xác thực để chuyển cho người nhận'}
          onToken={release}
          onCancel={() => setTarget(null)}
        />
      )}
    </Card>
  );
}

export function F10Vault() {
  const { data, error, loading, reload } = useLoad(() => Promise.all([getWallet(), getVault()]));
  const wallet = data?.[0];
  const items = data?.[1] ?? [];
  const holding = items.filter((i) => i.status === 'holding');
  const pending = holding.filter((i) => i.origin === 'transfer').reduce((s, i) => s + i.amount, 0);
  const [showAll, setShowAll] = useState(false);

  const [depositing, setDepositing] = useState(false);
  const [needPin, setNeedPin] = useState(false);
  const [amount, setAmount] = useState('');
  const [holdHours, setHoldHours] = useState(24);
  const [depositError, setDepositError] = useState(null);
  const amountNum = Number(amount.replace(/\D/g, ''));

  async function deposit(token) {
    setDepositError(null);
    try {
      await depositVault({ amount: amountNum, holdHours, webauthnToken: token });
      setDepositing(false);
      setNeedPin(false);
      setAmount('');
      reload();
    } catch (err) {
      setDepositError(err);
      setNeedPin(false);
    }
  }

  async function onRelease(id, target, token) {
    await releaseVault(id, { target, webauthnToken: token });
    reload();
  }

  const shown = showAll ? items : holding.length ? holding : items.slice(0, 3);

  return (
    <FeatureScreen title="Két an toàn" subtitle="Cho quyết định thêm thời gian." active="shield">
      <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1.5 rounded-2xl bg-mauve p-[18px] text-white">
        <p className="text-[10px] font-bold text-[#e8dff4]">SỐ DƯ KÉT</p>
        <p className="text-[30px] font-bold">{wallet ? money(wallet.vaultBalance) : '—'}</p>
        <p className="text-[12px]">
          Khoản chờ chuyển {money(pending)} · Ví {wallet ? money(wallet.balance) : '—'}
        </p>
      </div>

      {!depositing && (
        <Button onClick={() => setDepositing(true)} disabled={loading}>
          + Gửi vào két
        </Button>
      )}

      {depositing && (
        <div className="flex flex-col gap-3 rounded-2xl bg-soft p-3.5">
          <Input
            label="Số tiền (đ)"
            inputMode="numeric"
            value={amountNum ? vnd.format(amountNum) : ''}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="2.000.000"
          />
          <Select
            label="Giữ trong bao lâu?"
            value={holdHours}
            onChange={(e) => setHoldHours(Number(e.target.value))}
            options={HOLD_OPTIONS}
          />
          <ErrorBox error={depositError} />
          {needPin ? (
            <VerifyCard
              purpose="vault_deposit"
              title="Xác thực để gửi vào két"
              onToken={deposit}
              onCancel={() => setNeedPin(false)}
            />
          ) : (
            <div className="flex gap-2.5">
              <Button variant="ghost" className="flex-1" onClick={() => setDepositing(false)}>
                Huỷ
              </Button>
              <Button className="flex-1" disabled={amountNum < 1000} onClick={() => setNeedPin(true)}>
                Tiếp tục
              </Button>
            </div>
          )}
        </div>
      )}

      <div className="rounded-2xl bg-lav p-3 text-[12px] text-brand">
        ⌑ Gửi vào và lấy ra đều cần xác thực (Face ID hoặc PIN). Tiền trong két không tự chuyển cho
        người nhận.
      </div>

      </div>

      <div className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between text-[15px]">
        <span className="font-semibold">Khoản trong két</span>
        {items.length > shown.length || showAll ? (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="font-bold">
            {showAll ? 'Thu gọn' : 'Xem tất cả'}
          </button>
        ) : null}
      </div>
      {loading && <Loading />}
      <ErrorBox error={error} />
      {!loading && !error && items.length === 0 && (
        <EmptyKoala>Két đang trống. Khi gặp cảnh báo rủi ro, hãy chọn “Gửi nhờ vào két”.</EmptyKoala>
      )}
      {shown.map((item) => (
        <VaultItem key={item.id} item={item} onRelease={onRelease} />
      ))}

      <p className="text-[17px] font-bold text-ink">Thêm thời gian để suy nghĩ</p>
      <p className="text-[13px] text-muted">
        Khi gặp cảnh báo rủi ro cao, chọn “Gửi nhờ vào két”. Bạn tự chọn thời gian chờ; AI tiếp
        tục kiểm tra trong lúc chờ.
      </p>
      </div>
    </FeatureScreen>
  );
}
