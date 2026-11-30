import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import AuthShell, { ErrorText, Field, inputClass, primaryButtonClass } from '../components/AuthShell.jsx';
import { cancelTopup, createTopup, getTopup, getWallet, simulateTopupPaid } from '../api.js';

// Khớp server/src/wallet/dto/topup.dto.ts
const MIN = 10_000;
const MAX = 50_000_000;
const PRESETS = [100_000, 200_000, 500_000, 1_000_000, 2_000_000, 5_000_000];
const POLL_MS = 3000;

const BANKS = [
  { name: 'Vietcombank', short: 'VCB', color: '#0a6b3c' },
  { name: 'BIDV', short: 'BIDV', color: '#1a4c9c' },
  { name: 'VietinBank', short: 'CTG', color: '#0b5aa6' },
  { name: 'Agribank', short: 'AGR', color: '#a3203a' },
  { name: 'Techcombank', short: 'TCB', color: '#d71920' },
  { name: 'MB Bank', short: 'MB', color: '#1b3b8f' },
  { name: 'ACB', short: 'ACB', color: '#1d4ea3' },
  { name: 'VPBank', short: 'VPB', color: '#079548' },
  { name: 'TPBank', short: 'TPB', color: '#6b2c91' },
  { name: 'Sacombank', short: 'STB', color: '#0067ac' },
  { name: 'HDBank', short: 'HDB', color: '#e30613' },
  { name: 'VIB', short: 'VIB', color: '#f7941d' },
];

const vnd = new Intl.NumberFormat('vi-VN');

const QR_SIZE = 480;
const LOGO_RATIO = 0.22; // logo chiếm 22% cạnh; mức sửa lỗi H chịu được ~30% bị che

// Vẽ QR (mức sửa lỗi H) rồi đặt logo app vào giữa trên nền trắng bo góc.
async function renderQrWithLogo(payload) {
  const canvas = document.createElement('canvas');
  await QRCode.toCanvas(canvas, payload, {
    width: QR_SIZE,
    margin: 1,
    errorCorrectionLevel: 'H',
    color: { dark: '#30283e', light: '#ffffff' },
  });
  const ctx = canvas.getContext('2d');
  const size = canvas.width * LOGO_RATIO;
  const pad = size * 0.12;
  const x = (canvas.width - size) / 2;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(x - pad, x - pad, size + pad * 2, size + pad * 2, size * 0.25);
  ctx.fill();
  try {
    const logo = new Image();
    logo.src = '/favicon.svg';
    await logo.decode();
    ctx.drawImage(logo, x, x, size, size);
  } catch {
    /* không tải được logo: vẫn dùng QR trơn (ô trắng giữa không làm hỏng mã) */
  }
  return canvas.toDataURL('image/png');
}

function useCountdown(iso) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [iso]);
  if (!iso) return null;
  const left = Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000));
  return `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
}

function CopyRow({ label, value }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* trình duyệt chặn clipboard: bỏ qua */
    }
  }
  return (
    <div className="flex items-center justify-between gap-2 py-1.5">
      <span className="text-[12px] text-muted">{label}</span>
      <button type="button" onClick={copy} className="flex items-center gap-1.5 text-right">
        <span className="text-[13px] font-semibold text-ink">{value}</span>
        <span className="text-[10px] font-semibold text-brand">{copied ? 'Đã chép' : 'Chép'}</span>
      </button>
    </div>
  );
}

// Nạp tiền kiểu ví điện tử: chọn số tiền → mã QR → chọn ngân hàng → chuyển khoản → ví cộng tiền.
export default function TopupScreen() {
  const navigate = useNavigate();
  const [step, setStep] = useState('amount'); // amount | qr | done
  const [balance, setBalance] = useState(null);
  const [amount, setAmount] = useState('');
  const [order, setOrder] = useState(null);
  const [qrImg, setQrImg] = useState(null);
  const [bank, setBank] = useState(null);
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const pollRef = useRef(null);
  const countdown = useCountdown(step === 'qr' ? order?.expiresAt : null);

  useEffect(() => {
    getWallet()
      .then((w) => setBalance(w.balance))
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!order?.qrPayload) return undefined;
    let cancelled = false;
    renderQrWithLogo(order.qrPayload)
      .then((url) => !cancelled && setQrImg(url))
      .catch(() => !cancelled && setQrImg(null));
    return () => {
      cancelled = true;
    };
  }, [order?.qrPayload]);

  // Hỏi backend định kỳ: ở chế độ SePay, tiền về là webhook đổi trạng thái đơn
  useEffect(() => {
    if (step !== 'qr' || !order) return undefined;
    pollRef.current = setInterval(async () => {
      try {
        const o = await getTopup(order.id);
        setOrder(o);
        if (o.status === 'paid') finish(o);
      } catch {
        /* mạng chập chờn: lần sau hỏi lại */
      }
    }, POLL_MS);
    return () => clearInterval(pollRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, order?.id]);

  const value = Number(amount || 0);
  const expired = order?.status === 'expired' || (step === 'qr' && countdown === '00:00');

  function finish(o) {
    clearInterval(pollRef.current);
    setOrder(o);
    if (typeof o.balance === 'number') setBalance(o.balance);
    setWaiting(false);
    setStep('done');
  }

  async function submitAmount(e) {
    e.preventDefault();
    setError(null);
    if (value < MIN) return setError(`Mỗi lần nạp tối thiểu ${vnd.format(MIN)} đ.`);
    if (value > MAX) return setError(`Mỗi lần nạp tối đa ${vnd.format(MAX)} đ.`);
    setBusy(true);
    try {
      const o = await createTopup(value);
      setOrder(o);
      setBank(null);
      setStep('qr');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmTransferred() {
    setError(null);
    if (!bank) return setError('Chọn ngân hàng bạn dùng để chuyển khoản.');
    setWaiting(true);
    if (order.mode !== 'simulated') return; // chờ webhook, vòng hỏi định kỳ lo phần còn lại
    try {
      // Giả lập ngân hàng mất một chút để báo về, cho giống thật
      await new Promise((r) => setTimeout(r, 1500));
      const o = await simulateTopupPaid(order.id, bank);
      if (o.status === 'paid') finish(o);
    } catch (err) {
      setWaiting(false);
      setError(err.message);
    }
  }

  async function backToAmount() {
    clearInterval(pollRef.current);
    if (order?.status === 'pending') cancelTopup(order.id).catch(() => {});
    setOrder(null);
    setQrImg(null);
    setWaiting(false);
    setError(null);
    setStep('amount');
  }

  const subtitle = balance === null ? 'Đang tải số dư…' : `Số dư ví: ${vnd.format(balance)} đ`;

  if (step === 'done') {
    return (
      <AuthShell title="Nạp tiền thành công" subtitle={subtitle} onBack={() => navigate('/home')}>
        <div className="flex flex-col items-center gap-2 rounded-2xl bg-lav p-6 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-ok text-[28px] font-bold text-white">
            ✓
          </span>
          <p className="text-[13px] text-muted">Đã nạp vào ví</p>
          <p className="text-[26px] font-bold text-ink">+{vnd.format(order.amount)} đ</p>
          <p className="text-[12px] text-muted">
            Từ {order.bank ?? bank} · Mã {order.code}
          </p>
        </div>
        <button type="button" onClick={() => navigate('/home')} className={primaryButtonClass}>
          Về trang chủ
        </button>
        <button
          type="button"
          onClick={backToAmount}
          className="w-full rounded-xl bg-lav p-[13px] text-center text-[14px] font-bold text-ink"
        >
          Nạp thêm
        </button>
      </AuthShell>
    );
  }

  if (step === 'qr') {
    return (
      <AuthShell title="Quét mã để nạp tiền" subtitle={subtitle} onBack={backToAmount}>
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-lav p-4">
          <p className="text-[22px] font-bold text-ink">{vnd.format(order.amount)} đ</p>
          <div className="relative rounded-2xl bg-white p-3">
            {qrImg ? (
              <img src={qrImg} alt={`Mã QR nạp ${vnd.format(order.amount)} đ`} className="size-[200px]" />
            ) : (
              <div className="size-[200px]" />
            )}
            {expired && (
              <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-white/90 text-[13px] font-semibold text-danger">
                Mã QR đã hết hạn
              </div>
            )}
          </div>
          <p className="text-[12px] text-muted">
            {expired ? 'Tạo mã mới để tiếp tục' : `Mã hết hạn sau ${countdown ?? '15:00'}`}
          </p>
          {order.mode === 'simulated' && (
            <p className="rounded-lg bg-amber px-3 py-1.5 text-center text-[11px] text-ink">
              {order.qrIsVietQr
                ? 'Bản demo: không cần chuyển tiền thật. Quét để xem rồi bấm "Tôi đã chuyển khoản".'
                : 'Bản demo: mã QR này không dùng để chuyển tiền thật.'}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-line px-4 py-2">
          {order.receiver && (
            <>
              <CopyRow label="Ngân hàng" value={order.receiver.bankName} />
              <CopyRow label="Số tài khoản" value={order.receiver.account} />
              {order.receiver.accountName && <CopyRow label="Chủ tài khoản" value={order.receiver.accountName} />}
            </>
          )}
          <CopyRow label="Số tiền" value={String(order.amount)} />
          <CopyRow label="Nội dung (bắt buộc)" value={order.code} />
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-[13px] font-semibold text-ink">Chọn ngân hàng bạn chuyển khoản</p>
          <div className="grid grid-cols-4 gap-2">
            {BANKS.map((b) => (
              <button
                key={b.name}
                type="button"
                disabled={waiting || expired}
                onClick={() => setBank(b.name)}
                className={`flex flex-col items-center gap-1 rounded-xl p-2 ${
                  bank === b.name ? 'bg-lav ring-2 ring-brand' : 'bg-soft'
                }`}
              >
                <span
                  className="flex size-9 items-center justify-center rounded-full text-[10px] font-bold text-white"
                  style={{ background: b.color }}
                >
                  {b.short}
                </span>
                <span className="w-full truncate text-center text-[10px] text-ink">{b.name}</span>
              </button>
            ))}
          </div>
          {bank && !waiting && (
            <p className="text-[11px] text-muted">
              Mở app {bank}, quét mã QR (hoặc chuyển khoản theo thông tin trên) rồi bấm nút bên dưới.
            </p>
          )}
        </div>

        <ErrorText>{error}</ErrorText>
        {expired ? (
          <button type="button" onClick={backToAmount} className={primaryButtonClass}>
            Tạo mã mới
          </button>
        ) : (
          <button type="button" onClick={confirmTransferred} disabled={waiting} className={primaryButtonClass}>
            {waiting ? 'Đang chờ ngân hàng xác nhận…' : 'Tôi đã chuyển khoản'}
          </button>
        )}
        <button type="button" onClick={backToAmount} className="text-[13px] font-semibold text-muted">
          Huỷ giao dịch
        </button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Nạp tiền vào ví" subtitle={subtitle} onBack={() => navigate('/home')}>
      <form onSubmit={submitAmount} className="flex flex-col gap-3.5">
        <Field label="Số tiền cần nạp (đ)">
          <input
            inputMode="numeric"
            placeholder="Nhập số tiền"
            value={amount ? vnd.format(value) : ''}
            onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 9))}
            className={inputClass}
          />
        </Field>
        <div className="grid grid-cols-3 gap-2">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setAmount(String(p))}
              className={`rounded-xl p-2.5 text-[12px] font-semibold ${
                value === p ? 'bg-brand text-white' : 'bg-lav text-ink'
              }`}
            >
              {vnd.format(p)}
            </button>
          ))}
        </div>
        <ErrorText>{error}</ErrorText>
        <button type="submit" disabled={busy || !value} className={primaryButtonClass}>
          {busy ? 'Đang tạo mã…' : 'Tạo mã QR nạp tiền'}
        </button>
      </form>
    </AuthShell>
  );
}
