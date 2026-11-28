import { Link } from 'react-router-dom';
import FeatureScreen from '../components/FeatureScreen.jsx';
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

// F6 hiển thị kết quả kiểm thật (từ /transfers/check) của giao dịch gần nhất ở F5.
// Khi chưa có kết quả thật thì hiện dữ liệu mẫu, có ghi rõ là mẫu.
export function F6Anomaly() {
  const last = readLastCheck();
  const isSample = !last?.result;
  const { recipient, amount, result: r, at } = isSample ? SAMPLE : last;
  const lv = LEVEL[r.level] ?? LEVEL.medium;

  return (
    <FeatureScreen title="Phát hiện bất thường" subtitle="Thêm một lớp bảo vệ cho bạn." active="shield">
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

      <Link to="/f/5" className="rounded-xl bg-brand p-[13px] text-center text-[14px] font-bold text-white">
        Xử lý giao dịch này
      </Link>
      <p className="text-[10px] text-muted">Đánh giá từ dữ liệu giao dịch và thói quen của bạn. AI có thể nhầm.</p>
    </FeatureScreen>
  );
}
