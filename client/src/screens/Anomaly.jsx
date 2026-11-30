import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import FeatureScreen from '../components/FeatureScreen.jsx';
import { getNotifications, markNotificationRead } from '../api.js';
import { readLastCheck } from '../lastCheck.js';

const vnd = new Intl.NumberFormat('vi-VN');
const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

const LEVEL = {
  high: { label: '! RỦI RO CAO', title: 'Khoan chuyển khoản này', box: 'bg-blush', tone: 'text-danger' },
  medium: { label: '! RỦI RO VỪA', title: 'Kiểm tra lại trước khi chuyển', box: 'bg-amber', tone: 'text-amber-ink' },
  low: { label: '✓ RỦI RO THẤP', title: 'Giao dịch khá bình thường', box: 'bg-lav', tone: 'text-ok' },
};

// Kết quả xử lý giao dịch (status trả về từ /transfers)
const OUTCOME_LABEL = {
  sent: '✓ Giao dịch này đã được chuyển.',
  vaulted: '✓ Giao dịch này đã được gửi nhờ vào két.',
  cancelled: 'Giao dịch này đã được huỷ.',
};

// Loại thông báo liên quan đến giao dịch chuyển tiền và két
const TRANSFER_TYPES = ['transfer_followup', 'vault_alert'];

// Dữ liệu mẫu để xem giao diện khi chưa kiểm giao dịch nào ở F5
const SAMPLE = {
  recipient: { name: 'NGUYEN VAN A', bank: 'VCB', account: '0123456789' },
  amount: 10000000,
  at: Date.now(),
  result: {
    level: 'high',
    riskScore: 86,
    explanation: 'Bạn chưa từng chuyển quá 1,5 triệu cho người lạ. Đây là kiểu lừa làm nhiệm vụ nhận hoa hồng.',
    reasons: [
      { code: 'AMOUNT_UNUSUAL', message: 'Số tiền lớn hơn 8,3 lần mức bạn thường chuyển', evidence: 'Trung vị các khoản chuyển của bạn là 1.200.000 đ.' },
      { code: 'NEW_RECIPIENT', message: 'Người nhận hoàn toàn mới', evidence: 'Bạn chưa giao dịch với tài khoản này.' },
    ],
    scamMatch: { id: 'scam_task', title: 'Lừa làm nhiệm vụ nhận hoa hồng', source: 'Bộ Công an' },
  },
};

// Thông báo về giao dịch: nhắc lại sau khi vẫn chuyển, và cảnh báo két.
// Bấm vào thì đánh dấu đã đọc và mở đúng màn hướng dẫn.
function TransferNotices() {
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getNotifications()
      .then((list) => setItems(list.filter((n) => TRANSFER_TYPES.includes(n.type))))
      .catch((err) => setError(err));
  }, []);

  async function open(n) {
    if (!n.read) {
      try {
        await markNotificationRead(n.id);
        setItems((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      } catch {
        // Không đánh dấu được thì vẫn mở màn hướng dẫn
      }
    }
    const kind = n.action?.kind;
    if (kind === 'open_scam_help') navigate('/f/8');
    else if (kind === 'open_vault') navigate('/f/10');
  }

  if (error) return <p className="text-[12px] text-danger">Không tải được thông báo: {error.message}</p>;
  if (items === null) return <p className="text-[12px] text-muted">Đang tải thông báo…</p>;
  if (items.length === 0) return null;

  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-[16px] font-bold text-ink">Thông báo về giao dịch</p>
      {items.map((n) => (
        <button
          key={n.id}
          type="button"
          onClick={() => open(n)}
          className={`flex flex-col gap-1 rounded-2xl p-3.5 text-left ${n.read ? 'bg-soft' : 'bg-lav'}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-bold text-ink">{n.title}</span>
            {!n.read && <span className="size-2 rounded-full bg-mauve" aria-label="Chưa đọc" />}
          </div>
          <span className="text-[12px] text-muted">{n.body}</span>
          <span className="text-[10px] text-muted">{timeFormat.format(new Date(n.createdAt))}</span>
        </button>
      ))}
    </div>
  );
}

// F6 hiển thị kết quả kiểm thật (từ /transfers/check) của giao dịch gần nhất ở F5,
// cùng các thông báo nhắc lại và cảnh báo két từ backend.
// Khi chưa có kết quả thật thì hiện dữ liệu mẫu, có ghi rõ là mẫu.
export function F6Anomaly() {
  const last = readLastCheck();
  const isSample = !last?.result;
  const { recipient, amount, result: r, at } = isSample ? SAMPLE : last;

  // Chưa xử lý: mở F5 với đúng giao dịch đã kiểm (điền sẵn). Đã xử lý: mở F5 form trống.
  const actionTo =
    !isSample && !last.outcome
      ? `/f/5?${new URLSearchParams({
          account: recipient.account,
          bank: recipient.bank,
          name: recipient.name ?? '',
          amount: String(amount),
          note: last.note ?? '',
        }).toString()}`
      : '/f/5';
  const lv = LEVEL[r.level] ?? LEVEL.medium;

  return (
    <FeatureScreen title="Phát hiện bất thường" subtitle="Thêm một lớp bảo vệ cho bạn." active="shield">
      <div className="flex flex-col gap-3.5">
      {isSample && (
        <div className="flex flex-col gap-1 rounded-2xl bg-lav p-3">
          <p className="text-[11px] font-bold text-brand">CẦN KIỂM TRA MỘT GIAO DỊCH</p>
          <p className="text-[12px] text-muted">
            Kiểm một giao dịch ở "Kiểm trước khi chuyển" để xem kết quả thật.
          </p>
          <Link to="/f/5" className="text-[12px] font-bold text-brand">
            Kiểm giao dịch →
          </Link>
        </div>
      )}
      <div className={`flex flex-col gap-1.5 rounded-2xl p-4 ${lv.box}`}>
        <p className={`text-[11px] font-bold ${lv.tone}`}>
          {lv.label} · {r.riskScore}/100
        </p>
        <p className="text-[21px] font-bold text-ink">{lv.title}</p>
        <p className="text-[14px] font-bold text-ink">
          {vnd.format(amount)} đ → {recipient?.name || recipient?.account}
        </p>
        <p className="text-[11px] text-muted">
          {recipient?.bank} · {recipient?.account}
        </p>
        <p className="text-[10px] text-muted">Kiểm lúc {timeFormat.format(new Date(at))}</p>
      </div>

      <p className="text-[14px] text-ink">{r.explanation}</p>

      </div>

      <div className="flex flex-col gap-3.5">
      {r.reasons?.length > 0 && (
        <>
          <p className="text-[16px] font-bold text-ink">Vì sao khác với thói quen của bạn?</p>
          <div className="flex flex-col gap-2.5">
            {r.reasons.map((x, i) => (
              <div key={x.code ?? i} className="flex flex-col gap-[3px] rounded-2xl bg-soft p-[11px]">
                <p className="text-[13px] font-bold text-ink">{x.message}</p>
                {x.evidence && <p className="text-[12px] text-muted">{x.evidence}</p>}
              </div>
            ))}
          </div>
        </>
      )}

      {r.scamMatch && <p className="text-[13px] font-bold text-ink">Giống kịch bản: {r.scamMatch.title}</p>}

      {!isSample && last.outcome && (
        <p className="rounded-xl bg-soft p-3 text-[13px] font-semibold text-ink">
          {OUTCOME_LABEL[last.outcome] ?? 'Đã xử lý'}
        </p>
      )}
      <Link to={actionTo} className="rounded-xl bg-mauve p-[13px] text-center text-[14px] font-bold text-white">
        {!isSample && last.outcome ? 'Kiểm giao dịch khác' : 'Xử lý giao dịch này'}
      </Link>

      <TransferNotices />

      <p className="text-[10px] text-muted">Đánh giá từ dữ liệu giao dịch và thói quen của bạn. AI có thể nhầm.</p>
      </div>
    </FeatureScreen>
  );
}
