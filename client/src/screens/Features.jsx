import { useState } from 'react';
import { Link } from 'react-router-dom';
import FeatureScreen from '../components/FeatureScreen.jsx';
import { chatAssistant } from '../api.js';

// ---- Small building blocks shared by the feature screens --------------------

function Card({ tone = 'soft', className = '', children }) {
  const tones = {
    soft: 'bg-soft',
    lav: 'bg-lav',
    brand: 'bg-brand text-white',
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
function Segmented({ items, active = 0 }) {
  return (
    <div className="flex gap-1 rounded-2xl bg-soft p-1">
      {items.map((label, i) => (
        <div
          key={label}
          className={`flex-1 rounded-[9px] py-[7px] text-center text-[12px] ${
            i === active ? 'bg-brand font-bold text-white' : 'text-muted'
          }`}
        >
          {label}
        </div>
      ))}
    </div>
  );
}

function Button({ variant = 'primary', children }) {
  const styles =
    variant === 'primary'
      ? 'bg-brand text-white'
      : 'bg-lav text-brand';
  return (
    <div className={`rounded-xl p-[13px] text-center text-[14px] font-bold ${styles}`}>
      {children}
    </div>
  );
}

function Label({ children }) {
  return <p className="text-[11px] font-semibold text-muted">{children}</p>;
}

function Field({ label, value }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <div className="rounded-[10px] bg-soft p-3 text-[14px] font-semibold text-ink">{value}</div>
    </div>
  );
}

// ---- F1 · Sổ chi tiêu tự động ----------------------------------------------

export function F1Ledger() {
  return (
    <FeatureScreen title="Sổ chi tiêu" subtitle="AI ghi chép, bạn chủ động." active="wallet">
      <div className="rounded-2xl bg-brand p-4 text-white">
        <div className="flex items-center justify-between text-[11px] font-semibold">
          <span>THÁNG 06 / 2026</span>
        </div>
        <p className="mt-1 text-[29px] font-bold">8.450.000 đ</p>
        <p className="mt-1 text-[12px] text-lav">↓ 12% so với tháng trước · Đã đồng bộ</p>
      </div>

      <Link
        to="/f/11"
        className="flex items-center gap-3 rounded-xl bg-lav p-3.5 text-left text-[14px] font-bold text-brand"
      >
        {/* Kính lúp soi tờ giấy */}
        <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M5 2.5h9l4 4v8" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M5 2.5v15.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M8 9.5h5M8 12.5h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          <circle cx="17.5" cy="16.5" r="4.2" stroke="currentColor" strokeWidth="1.6" />
          <path d="M20.5 19.5l3.2 3.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <span>Soi hóa đơn / sao kê</span>
      </Link>

      <Segmented items={['Tất cả', 'Chờ duyệt · 2', 'Theo nhóm']} />

      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">Giao dịch gần đây</h2>
        <span className="text-[12px] font-bold">Xem tất cả</span>
      </div>

      <div className="flex flex-col gap-2">
        {[
          ['Ăn trưa · Cơm nhà', '−65.000 đ', 'Ăn uống · AI phân loại ✓'],
          ['Grab · Di chuyển', '−42.000 đ', 'Đi lại · AI phân loại ✓'],
          ['Siêu thị WinMart', '−385.000 đ', 'Mua sắm · Từ ảnh hóa đơn ✓'],
        ].map(([name, amount, meta]) => (
          <Card key={name}>
            <Row left={name} right={amount} />
            <p className="text-[11px] text-brand">{meta}</p>
          </Card>
        ))}
      </div>

      <div className="rounded-2xl bg-lav p-3 text-[12px] text-brand">
        ✓ AI đã phân loại 46/48 giao dịch. Bạn có thể đổi nhóm bất cứ lúc nào.
      </div>
    </FeatureScreen>
  );
}

// ---- F2 · Tổng kết bằng lời ------------------------------------------------

export function F2Summary() {
  const bars = [28, 44, 34, 60, 48, 38, 24];
  const days = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  return (
    <FeatureScreen title="Tổng kết của bạn" subtitle="Hiểu tiền của mình qua từng tuần." active="chart">
      <Segmented items={['Tuần này', 'Tháng này']} />

      <div className="flex flex-col gap-2.5 rounded-2xl bg-lav p-[18px]">
        <p className="text-[10px] font-bold text-brand">01 – 07 THÁNG 06</p>
        <p className="text-[25px] font-bold leading-[1.35] text-ink">
          Một tuần chi tiêu có chủ đích hơn.
        </p>
        <p className="text-[15px] leading-[1.35] text-ink">
          Bạn đã chi 2.140.000 đ, ít hơn tuần trước 320.000 đ (13%). Khoản giảm chủ yếu đến từ ăn
          ngoài.
        </p>
        <div className="flex items-center justify-between text-[13px] text-brand">
          <span className="font-semibold">Tổng chi tuần này</span>
          <span className="font-bold">2.140.000 đ</span>
        </div>
        <div className="flex items-end gap-3">
          {bars.map((h, i) => (
            <div key={days[i]} className="flex flex-1 flex-col items-center gap-1">
              <div
                className={`w-full rounded-[4px] ${i === 3 ? 'bg-brand' : 'bg-[#c7b8dd]'}`}
                style={{ height: `${h}px` }}
              />
              <span className="text-[9px] text-muted">{days[i]}</span>
            </div>
          ))}
        </div>
      </div>

      <Card tone="soft">
        <p className="text-[15px] font-bold text-ok">↓ Ăn ngoài giảm 28%</p>
        <p className="text-[13px] text-muted">Bạn tự nấu 4 bữa, tiết kiệm khoảng 250.000 đ.</p>
      </Card>
      <Card tone="blush">
        <p className="text-[15px] font-bold text-danger">↗ Mua sắm tăng 180.000 đ</p>
        <p className="text-[13px] text-muted">Chủ yếu từ đơn WinMart ngày 05/06.</p>
      </Card>

      <Link to="/f/4" className="block">
        <Button>Hỏi AI về tổng kết này</Button>
      </Link>
    </FeatureScreen>
  );
}

// ---- F3 · Ngân sách và mục tiêu -------------------------------------------

export function F3Budget() {
  const groups = [
    { name: 'Ăn uống', used: '2.100.000 / 3.000.000', value: 70, color: 'bg-mauve' },
    { name: 'Mua sắm', used: '1.800.000 / 2.000.000', value: 90, color: 'bg-[#c17184]' },
    { name: 'Đi lại', used: '650.000 / 1.000.000', value: 65, color: 'bg-mauve' },
  ];
  return (
    <FeatureScreen title="Ngân sách & mục tiêu" subtitle="Từng bước đến điều bạn muốn." active="chart">
      <div className="flex flex-col gap-1.5 rounded-2xl bg-brand p-4 text-white">
        <div className="flex items-center justify-between text-[10px] font-semibold">
          <span>NGÂN SÁCH THÁNG 06</span>
          <span className="font-bold">Chỉnh sửa</span>
        </div>
        <p className="whitespace-nowrap text-[18px] font-bold">8.450.000 / 12.000.000 đ</p>
        <p className="text-[12px]">Còn 3.550.000 đ cho 23 ngày tới</p>
      </div>

      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold">Theo nhóm</h2>
          <span className="text-[13px] font-bold">+ Thêm</span>
        </div>
        {groups.map((g) => (
          <div key={g.name} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-semibold">{g.name}</span>
              <span className="font-bold">{g.used}</span>
            </div>
            <Progress value={g.value} color={g.color} />
          </div>
        ))}
      </div>

      <Card tone="lav" className="p-3.5">
        <div className="flex items-center justify-between text-[14px] font-semibold">
          <span>Du lịch Đà Nẵng</span>
          <span className="font-bold">60%</span>
        </div>
        <p className="text-[13px] font-bold text-brand">6.000.000 / 10.000.000 đ</p>
        <Progress value={60} />
        <p className="text-[11px] text-muted">Góp thêm 1.000.000 đ/tháng để đạt vào tháng 10.</p>
      </Card>

      <Card tone="soft" className="gap-2 p-3.5">
        <div className="flex items-center justify-between text-[14px] font-semibold">
          <span>Đăng ký & hóa đơn</span>
          <span className="font-bold">2 sắp tới</span>
        </div>
        <Row left={<span className="text-[12px]">Netflix · Gói đăng ký</span>} right="260.000 đ" />
        <p className="text-[11px] text-muted">AI phát hiện định kỳ · Gia hạn 10/06</p>
        <Row left={<span className="text-[12px]">Tiền điện · Hạn 12/06</span>} right="480.000 đ" />
        <p className="text-[11px] text-brand">◉ Nhắc trước hạn 2 ngày · Đã bật</p>
      </Card>

      <Button variant="secondary">+ Tạo mục tiêu mới</Button>
    </FeatureScreen>
  );
}

// ---- F4 · Hỏi trợ lý -------------------------------------------------------

export function F4Assistant() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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
      <div className="flex flex-col gap-2.5">
        <Card tone="lav" className="text-[12px] text-brand">
          ✧ Tôi có thể giúp bạn hiểu chi tiêu, lập kế hoạch và nhận diện dấu hiệu rủi ro.
        </Card>
        {messages.length === 0 && (
          <button
            type="button"
            onClick={(event) => sendMessage(event, 'Tháng này tiền ăn của mình bao nhiêu?')}
            className="rounded-xl bg-lav p-[13px] text-left text-[13px] font-bold text-brand"
          >
            Tháng này tiền ăn của mình bao nhiêu?
          </button>
        )}

        {messages.map((message, index) => (
          <div
            key={`${message.role}-${index}`}
            className={`max-w-[92%] rounded-2xl p-3.5 text-[14px] ${
              message.role === 'user'
                ? 'self-end bg-brand font-semibold text-white'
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
            className="rounded-xl bg-brand px-4 py-2 text-[14px] font-bold text-white disabled:opacity-50"
          >
            {loading ? '…' : '↑'}
          </button>
        </form>
        <p className="text-[10px] text-muted">AI có thể nhầm. Hãy kiểm tra trước khi quyết định.</p>
      </div>
    </FeatureScreen>
  );
}

// ---- F5 · Kiểm trước khi chuyển -------------------------------------------

export function F5PreTransfer() {
  return (
    <FeatureScreen title="Kiểm trước khi chuyển" subtitle="Dừng một nhịp, kiểm tra an tâm." active="shield">
      <Segmented items={['Người nhận', 'Quét QR', 'Link thanh toán']} />

      <div className="flex flex-col gap-1">
        <p className="text-[21px] font-bold text-ink">Kiểm tra trước một bước</p>
        <p className="text-[13px] text-muted">
          Đối chiếu người nhận và trang bán hàng trước khi bạn xác nhận chuyển tiền.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <Field label="Số tài khoản" value="0123 4567 8901" />
        <div className="flex gap-2.5">
          <div className="flex flex-1 flex-col gap-1.5">
            <Label>Ngân hàng</Label>
            <div className="rounded-[10px] bg-soft p-3 text-[14px] font-semibold text-ink">
              Vietcombank ⌄
            </div>
          </div>
          <div className="flex flex-1 flex-col gap-1.5">
            <Label>Tên người nhận</Label>
            <div className="rounded-[10px] bg-soft p-3 text-[14px] font-semibold text-ink">
              NGUYEN VAN A
            </div>
          </div>
        </div>
        <Field label="Số tiền" value="10.000.000 đ" />
        <Field label="Trang bán hàng (không bắt buộc)" value="https://mayhome-sale.example" />
      </div>

      <div className="rounded-2xl bg-lav p-3 text-[12px] text-brand">
        ↗ Từ QR hoặc link thanh toán, KHOANDA tự điền thông tin để bạn kiểm tra lại.
      </div>

      <Button>Kiểm tra giao dịch</Button>
      <p className="text-[11px] text-muted">
        Chưa chuyển tiền ở bước này. Kết quả chỉ hỗ trợ đánh giá rủi ro, không bảo đảm an toàn.
      </p>
    </FeatureScreen>
  );
}

// ---- F6 · Phát hiện bất thường --------------------------------------------

export function F6Anomaly() {
  const reasons = [
    ['01  Số tiền lớn hơn 8,3 lần', 'Trung vị các khoản chuyển của bạn là 1.200.000 đ.'],
    ['02  Người nhận hoàn toàn mới', 'Bạn chưa giao dịch với tài khoản này.'],
    ['03  Shop chưa được xác minh', 'Tên người nhận không trùng tên shop MayHome.'],
  ];
  return (
    <FeatureScreen title="Phát hiện bất thường" subtitle="Thêm một lớp bảo vệ cho bạn." active="shield">
      <div className="flex flex-col gap-1.5 rounded-2xl bg-blush p-4">
        <p className="text-[11px] font-bold text-danger">! RỦI RO CAO</p>
        <p className="text-[23px] font-bold text-ink">Khoan chuyển khoản này</p>
        <p className="text-[14px] font-bold text-danger">10.000.000 đ → NGUYEN VAN A</p>
        <p className="text-[11px] text-muted">VCB · 0123 4567 8901</p>
      </div>

      <p className="text-[16px] font-bold text-ink">Vì sao khác với thói quen của bạn?</p>
      <div className="flex flex-col gap-2.5">
        {reasons.map(([title, desc]) => (
          <Card key={title} tone="soft" className="gap-[3px] p-[11px]">
            <p className="text-[13px] font-bold text-ink">{title}</p>
            <p className="text-[12px] text-muted">{desc}</p>
          </Card>
        ))}
      </div>

      <div className="flex gap-2">
        <div className="flex-1 rounded-2xl bg-soft p-2 text-center text-[10px] font-bold text-muted">
          Thấp · Ghi chú
        </div>
        <div className="flex-1 rounded-2xl bg-amber p-2 text-center text-[10px] font-bold text-amber-ink">
          Vừa · Nhắc
        </div>
        <div className="flex-1 rounded-2xl bg-blush p-2 text-center text-[10px] font-bold text-danger">
          Cao · Dừng lại
        </div>
      </div>

      <Button>Gửi nhờ vào két</Button>
      <div className="flex items-center justify-between text-[13px] font-semibold text-muted">
        <span>Tôi vẫn muốn chuyển</span>
        <span className="font-bold">→</span>
      </div>
      <Card tone="lav" className="p-3">
        <p className="text-[12px] text-brand">◉ Nhắc lại sau khi vẫn chuyển · Đã bật</p>
      </Card>
    </FeatureScreen>
  );
}

// ---- F7 · Kiểm nhanh -------------------------------------------------------

export function F7QuickCheck() {
  return (
    <FeatureScreen title="Kiểm nhanh" subtitle="Kiểm chứng trước khi tin." active="shield">
      <div className="flex flex-col gap-1">
        <p className="text-[21px] font-bold text-ink">Có gì khiến bạn băn khoăn?</p>
        <p className="text-[13px] text-muted">Dán link hoặc tải ảnh lời mời, quảng cáo hay trang bán hàng.</p>
      </div>

      <Field label="Link cần kiểm tra" value="https://dautu-30.example" />

      <div className="flex flex-col gap-1 rounded-2xl bg-lav p-3.5">
        <div className="flex items-center justify-between text-[14px] font-semibold text-brand">
          <span>↑ Tải ảnh hoặc ảnh chụp màn hình</span>
          <span className="font-bold">+</span>
        </div>
        <p className="text-[10px] text-muted">JPG, PNG · Tối đa 10 MB</p>
      </div>

      <Button>Phân tích nội dung</Button>

      <div className="flex flex-col gap-2 rounded-2xl bg-blush p-4">
        <div className="flex items-center justify-between text-[10px] font-semibold text-danger">
          <span>! NHIỀU DẤU HIỆU RỦI RO</span>
          <span className="font-bold">3 dấu hiệu</span>
        </div>
        <p className="text-[21px] font-bold text-ink">Lợi nhuận cao, rủi ro thật</p>
        <p className="text-[14px] text-ink">
          Lời mời “lãi 30% mỗi tháng” có dấu hiệu của mô hình đầu tư lừa đảo.
        </p>
        <p className="text-[12px] text-danger">• Cam kết lợi nhuận bất thường</p>
        <p className="text-[12px] text-danger">• Thúc giục nạp tiền trong 30 phút</p>
        <p className="text-[12px] text-danger">• Không có thông tin pháp lý rõ ràng</p>
        <p className="text-[13px] font-bold text-ink">
          Khuyến nghị: Không nạp tiền hoặc cung cấp OTP.
        </p>
      </div>

      <div className="flex items-center justify-between text-[13px] font-semibold text-brand">
        <span>Xem phân tích chi tiết</span>
        <span className="font-bold">→</span>
      </div>
      <p className="text-[10px] text-muted">
        Đánh giá từ nội dung bạn cung cấp, không phải kết luận pháp lý.
      </p>
    </FeatureScreen>
  );
}

// ---- F8 · Hỗ trợ khi bị lừa -----------------------------------------------

export function F8ScamSupport() {
  const steps = [
    ['1  Báo giao dịch cho ngân hàng', 'Yêu cầu hỗ trợ tra soát và ngăn chặn nếu còn có thể.'],
    ['2  Lưu lại bằng chứng', 'Biên lai, số tài khoản, link và ảnh trò chuyện.'],
    ['3  Trình báo cơ quan công an', 'Mang giấy tờ tùy thân và hồ sơ bằng chứng.'],
  ];
  return (
    <FeatureScreen title="Hỗ trợ khi bị lừa" subtitle="Bình tĩnh, tôi sẽ đồng hành cùng bạn." active="shield">
      <div className="flex flex-col gap-2.5 rounded-2xl bg-blush p-4">
        <p className="text-[22px] font-bold text-ink">Bạn không có lỗi khi bị lừa.</p>
        <p className="text-[14px] text-danger">
          Đừng chuyển thêm tiền. Không trả “phí lấy lại tiền” cho bất kỳ ai.
        </p>
        <Button>Liên hệ ngân hàng ngay</Button>
      </div>

      <div className="flex flex-col gap-2">
        {steps.map(([title, desc]) => (
          <Card key={title} tone="soft" className="gap-1 p-3">
            <p className="text-[14px] font-bold text-ink">{title}</p>
            <p className="text-[12px] text-muted">{desc}</p>
          </Card>
        ))}
      </div>

      <Card tone="lav" className="gap-2 p-3.5">
        <div className="flex items-center justify-between text-[14px] font-semibold text-ink">
          <span>Hồ sơ sự việc</span>
          <span className="font-bold">0/4 tài liệu</span>
        </div>
        <p className="text-[12px] font-semibold text-brand">+ Thêm giao dịch, ảnh và nội dung trao đổi</p>
        <p className="text-[12px] text-muted">
          □ Đồng ý chia sẻ dấu hiệu đã ẩn danh để cảnh báo cộng đồng.
        </p>
      </Card>

      <Button>Tạo hồ sơ báo cáo</Button>
      <p className="text-[10px] text-muted">
        KHOANDA không thể cam kết thu hồi tiền. Thông tin cá nhân không được công khai.
      </p>
    </FeatureScreen>
  );
}

// ---- F9 · Chế độ dùng thử --------------------------------------------------

export function F9DemoMode() {
  const scenarios = [
    ['01  Đầu tư lợi nhuận cao', 'Lãi 30%/tháng, hứa rút tiền bất cứ lúc nào.'],
    ['02  Làm nhiệm vụ nhận hoa hồng', 'Nạp tiền để mở khóa nhiệm vụ tiếp theo.'],
    ['03  Shop giả, giá rẻ bất ngờ', 'Chuyển khoản đặt cọc vào tài khoản cá nhân.'],
  ];
  return (
    <FeatureScreen title="Trải nghiệm dùng thử" subtitle="Khám phá an toàn, không dùng tiền thật." active="home">
      <div className="flex flex-col gap-1.5 rounded-2xl bg-brand p-4 text-white">
        <p className="text-[10px] font-bold text-[#e8dff4]">CHỈ LÀ MÔ PHỎNG</p>
        <p className="text-[23px] font-bold">Thử trước, an tâm hơn.</p>
        <p className="text-[13px]">3 tháng giao dịch mẫu · 04–06/2026</p>
        <div className="mt-1 flex gap-2.5 text-[18px] font-bold">
          <p className="flex-1">144 giao dịch</p>
          <p className="flex-1">0 đ tiền thật</p>
        </div>
      </div>

      <div className="rounded-2xl bg-lav p-3 text-[12px] text-brand">
        Không cần liên kết ngân hàng. Mọi thao tác trong chế độ này đều không phát sinh tiền thật.
      </div>

      <div className="flex items-center justify-between text-[14px]">
        <span className="font-semibold">Chọn tình huống để thử</span>
        <span className="font-bold">3 kịch bản</span>
      </div>
      <div className="flex flex-col gap-2.5">
        {scenarios.map(([title, desc]) => (
          <Card key={title} tone="soft" className="gap-1 p-3.5">
            <div className="flex items-center justify-between text-[14px] font-semibold text-ink">
              <span>{title}</span>
              <span className="font-bold">→</span>
            </div>
            <p className="text-[12px] text-muted">{desc}</p>
          </Card>
        ))}
      </div>

      <Button>Bắt đầu dùng thử</Button>
      <div className="flex items-center justify-between text-[12px] font-semibold text-brand">
        <span>Đặt lại dữ liệu mẫu</span>
        <span className="font-bold">↺</span>
      </div>
    </FeatureScreen>
  );
}

// ---- F10 · Két an toàn -----------------------------------------------------

export function F10Vault() {
  return (
    <FeatureScreen title="Két an toàn" subtitle="Cho quyết định thêm thời gian." active="wallet">
      <div className="flex flex-col gap-1.5 rounded-2xl bg-brand p-[18px] text-white">
        <p className="text-[10px] font-bold text-[#e8dff4]">SỐ DƯ KÉT</p>
        <p className="text-[30px] font-bold">6.000.000 đ</p>
        <p className="text-[12px]">Tiết kiệm 6.000.000 đ · Khoản đang chờ 0 đ</p>
      </div>

      <div className="flex gap-2.5">
        <div className="flex-1 rounded-xl bg-brand p-[13px] text-center text-[14px] font-bold text-white">
          + Gửi vào két
        </div>
        <div className="flex-1 rounded-xl bg-lav p-[13px] text-center text-[14px] font-bold text-brand">
          Lấy ra
        </div>
      </div>

      <div className="rounded-2xl bg-lav p-3 text-[12px] text-brand">
        ⌑ Gửi vào và lấy ra đều cần xác thực Face ID. Tiền trong két không tự chuyển cho người
        nhận.
      </div>

      <div className="flex items-center justify-between text-[15px]">
        <span className="font-semibold">Khoản tiết kiệm của bạn</span>
        <span className="font-bold">Xem tất cả</span>
      </div>
      <Card tone="lav" className="gap-1.5 p-4">
        <div className="flex items-center justify-between text-[14px] font-semibold text-ink">
          <span>Du lịch Đà Nẵng</span>
          <span className="font-bold">6.000.000 đ</span>
        </div>
        <p className="text-[12px] text-brand">Khoản tiết kiệm chủ động · Đã xác thực</p>
      </Card>
      <Card tone="soft" className="gap-1.5 p-3.5">
        <div className="flex items-center justify-between text-[14px] font-semibold text-ink">
          <span>Tự gửi vào két</span>
          <span className="font-bold">Đang tắt</span>
        </div>
        <p className="text-[12px] text-muted">
          Chọn số tiền và lịch gửi tiết kiệm của bạn. Mỗi lần gửi đều cần Face ID.
        </p>
        <div className="mt-1 rounded-xl bg-lav p-[13px] text-center text-[14px] font-bold text-brand">
          Thiết lập lịch gửi
        </div>
      </Card>

      <p className="text-[17px] font-bold text-ink">Thêm thời gian để suy nghĩ</p>
      <p className="text-[13px] text-muted">
        Khi gặp cảnh báo rủi ro cao, chọn “Gửi nhờ vào két”. Bạn tự chọn thời gian chờ; AI tiếp
        tục kiểm tra trong lúc chờ.
      </p>
    </FeatureScreen>
  );
}
