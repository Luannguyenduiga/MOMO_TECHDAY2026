import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { startRegistration } from '@simplewebauthn/browser';
import AuthShell, { ErrorText, Field, inputClass, primaryButtonClass } from '../components/AuthShell.jsx';
import Avatar from '../components/Avatar.jsx';
import {
  getMe,
  getNotifications,
  getRegisterOptions,
  logout,
  markNotificationRead,
  setPin,
  verifyRegistration,
} from '../api.js';
import EmptyKoala from '../components/EmptyKoala.jsx';

const PIN_RE = /^\d{6}$/;

// ---- Hồ sơ / Cài đặt -------------------------------------------------------

export function ProfileScreen() {
  const navigate = useNavigate();
  const [me, setMe] = useState(null);
  const [error, setError] = useState(null);
  const [copiedAccount, setCopiedAccount] = useState(false);

  useEffect(() => {
    getMe().then(setMe).catch((err) => setError(err.message));
  }, []);

  const rows = [
    { label: 'Đặt / đổi mã PIN', hint: me?.hasPin ? 'Đã đặt' : 'Chưa đặt', to: '/pin' },
    { label: 'Đăng ký Face ID', hint: me?.hasPasskey ? 'Đã đăng ký' : 'Chưa đăng ký', to: '/face-id' },
  ];

  function signOut() {
    logout();
    navigate('/login');
  }

  async function copyAccountNumber() {
    if (!me?.accountNumber) return;
    try {
      await navigator.clipboard.writeText(me.accountNumber);
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 1800);
    } catch {
      setError('Không thể sao chép số tài khoản trên trình duyệt này.');
    }
  }

  return (
    <AuthShell title="Hồ sơ / Cài đặt" subtitle={me ? `${me.name} · ${me.email}` : 'Đang tải…'} onBack={() => navigate('/home')} withNav wide>
      <ErrorText>{error}</ErrorText>
      <div className="flex items-center gap-3.5 rounded-2xl bg-lav p-4">
        <Avatar name={me?.name} seed={me?.id} size={64} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-[16px] font-bold text-ink">{me?.name ?? 'Đang tải…'}</span>
          <span className="truncate text-[12px] text-muted">{me?.email}</span>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-brand/15 bg-white p-4">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[11px] font-semibold text-muted">Số tài khoản KHOANDA</span>
          <span className="font-mono text-[19px] font-bold tracking-[0.08em] text-ink">
            {me?.accountNumber ?? 'Đang tải…'}
          </span>
        </div>
        <button
          type="button"
          onClick={copyAccountNumber}
          disabled={!me?.accountNumber}
          className="shrink-0 rounded-xl bg-lav px-3 py-2 text-[12px] font-bold text-brand disabled:opacity-50"
        >
          {copiedAccount ? 'Đã chép' : 'Sao chép'}
        </button>
      </div>
      <div className="flex flex-col gap-2.5">
        {rows.map((r) => (
          <Link key={r.to} to={r.to} className="flex items-center justify-between rounded-2xl bg-lav p-4">
            <div className="flex flex-col gap-1">
              <span className="text-[14px] font-semibold text-ink">{r.label}</span>
              <span className="text-[11px] text-muted">{r.hint}</span>
            </div>
            <span className="text-[18px] font-bold text-brand">›</span>
          </Link>
        ))}
      </div>
      <button
        type="button"
        onClick={signOut}
        className="mt-2 w-full rounded-xl bg-blush p-[13px] text-center text-[14px] font-bold text-danger"
      >
        Đăng xuất
      </button>
    </AuthShell>
  );
}

// ---- Đặt / đổi mã PIN ------------------------------------------------------

export function PinScreen() {
  const navigate = useNavigate();
  const [hasPin, setHasPin] = useState(null);
  const [currentPin, setCurrentPin] = useState('');
  const [pin, setPinValue] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    getMe().then((me) => setHasPin(me.hasPin)).catch((err) => setError(err.message));
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError(null);
    if (!PIN_RE.test(pin)) return setError('PIN gồm đúng 6 chữ số.');
    if (pin !== confirm) return setError('Hai lần nhập PIN chưa khớp.');
    if (hasPin && !PIN_RE.test(currentPin)) return setError('Nhập PIN hiện tại (6 chữ số).');
    setBusy(true);
    try {
      await setPin(pin, hasPin ? currentPin : undefined);
      setDone(true);
      setCurrentPin('');
      setPinValue('');
      setConfirm('');
      setHasPin(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const title = hasPin ? 'Đổi mã PIN' : 'Đặt mã PIN';

  return (
    <AuthShell
      title={title}
      subtitle="PIN 6 số dùng thay Face ID khi chuyển vào két."
      onBack={() => navigate('/profile')}
    >
      <form onSubmit={submit} className="flex flex-col gap-3.5">
        {hasPin && (
          <Field label="PIN hiện tại">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
              className={inputClass}
            />
          </Field>
        )}
        <Field label="PIN mới (6 số)">
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pin}
            onChange={(e) => setPinValue(e.target.value.replace(/\D/g, ''))}
            className={inputClass}
          />
        </Field>
        <Field label="Nhập lại PIN mới">
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value.replace(/\D/g, ''))}
            className={inputClass}
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        {done && <p className="text-[12px] font-semibold text-ok">Đã lưu PIN.</p>}
        <button type="submit" disabled={busy || hasPin === null} className={primaryButtonClass}>
          {busy ? 'Đang lưu…' : 'Lưu PIN'}
        </button>
      </form>
    </AuthShell>
  );
}

// ---- Đăng ký Face ID -------------------------------------------------------

export function FaceIdScreen() {
  const navigate = useNavigate();
  const [registered, setRegistered] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    getMe().then((me) => setRegistered(me.hasPasskey)).catch((err) => setError(err.message));
  }, []);

  async function register() {
    setBusy(true);
    setError(null);
    try {
      // Backend trả về options; trình duyệt hiện hộp thoại Face ID / vân tay
      const optionsJSON = await getRegisterOptions();
      const response = await startRegistration({ optionsJSON });
      await verifyRegistration(response);
      setDone(true);
      setRegistered(true);
    } catch (err) {
      setError(
        err.name === 'NotAllowedError'
          ? 'Bạn đã huỷ đăng ký. Thử lại khi sẵn sàng.'
          : err.message,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Đăng ký Face ID"
      subtitle="Dùng Face ID hoặc vân tay để xác nhận chuyển tiền."
      onBack={() => navigate('/profile')}
    >
      <div className="rounded-2xl bg-lav p-4">
        <p className="text-[14px] font-semibold text-ink">
          {registered ? 'Thiết bị này đã đăng ký Face ID.' : 'Thiết bị này chưa đăng ký Face ID.'}
        </p>
        <p className="mt-1 text-[12px] text-muted">
          Máy không có sinh trắc học? Bạn vẫn dùng được mã PIN.
        </p>
      </div>
      <ErrorText>{error}</ErrorText>
      {done && <p className="text-[12px] font-semibold text-ok">Đăng ký Face ID thành công.</p>}
      <button type="button" onClick={register} disabled={busy || registered === null} className={primaryButtonClass}>
        {busy ? 'Đang đăng ký…' : registered ? 'Đăng ký lại' : 'Đăng ký Face ID'}
      </button>
    </AuthShell>
  );
}

// ---- Thông báo -------------------------------------------------------------

const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export function NotificationsScreen() {
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getNotifications().then(setItems).catch((err) => setError(err.message));
  }, []);

  async function open(n) {
    if (n.read) return;
    try {
      await markNotificationRead(n.id);
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <AuthShell title="Thông báo" subtitle="Nhắc nhở và cảnh báo mới nhất." onBack={() => navigate('/home')} withNav wide>
      <ErrorText>{error}</ErrorText>
      {items === null && !error && <p className="text-[12px] text-muted">Đang tải…</p>}
      {items?.length === 0 && <EmptyKoala>Chưa có thông báo nào.</EmptyKoala>}
      <div className="flex flex-col gap-2.5">
        {items?.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => open(n)}
            className={`flex flex-col gap-1 rounded-2xl p-4 text-left ${n.read ? 'bg-soft' : 'bg-lav'}`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-semibold text-ink">{n.title}</span>
              {!n.read && <span className="size-2 rounded-full bg-mauve" aria-label="Chưa đọc" />}
            </div>
            <span className="text-[12px] text-muted">{n.body}</span>
            <span className="text-[10px] text-muted">{timeFormat.format(new Date(n.createdAt))}</span>
          </button>
        ))}
      </div>
    </AuthShell>
  );
}
