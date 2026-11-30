import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import FeatureScreen from '../components/FeatureScreen.jsx';
import { uploadQuickCheck } from '../api.js';

const MAX_BYTES = 5 * 1024 * 1024; // khớp MAX_IMAGE_BYTES ở backend
const ACCEPT = ['image/png', 'image/jpeg', 'image/webp'];

const KINDS = [
  { value: 'transaction_history', label: 'Sao kê' },
  { value: 'payment_page', label: 'Hóa đơn' },
];

const LEVEL = {
  high: { text: 'NGUY CƠ CAO', box: 'bg-blush', tone: 'text-danger' },
  medium: { text: 'CẦN CHÚ Ý', box: 'bg-lav', tone: 'text-brand' },
  low: { text: 'RỦI RO THẤP', box: 'bg-lav', tone: 'text-brand' },
};

const vnd = new Intl.NumberFormat('vi-VN');

export default function UploadStatement() {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [searchParams] = useSearchParams();
  const fromUrl = searchParams.get('kind');
  const [kind, setKind] = useState(
    KINDS.some((k) => k.value === fromUrl) ? fromUrl : KINDS[0].value,
  );
  const [status, setStatus] = useState('idle'); // idle | uploading | done | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  // Giải phóng URL xem trước khi đổi ảnh hoặc rời màn hình.
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  function onPick(e) {
    const picked = e.target.files?.[0];
    e.target.value = ''; // cho phép chọn lại cùng một file
    setResult(null);
    setError(null);
    if (!picked) return;
    if (!ACCEPT.includes(picked.type)) {
      setError('Chỉ nhận ảnh PNG, JPEG hoặc WebP.');
      return;
    }
    if (picked.size > MAX_BYTES) {
      setError('Ảnh tối đa 5 MB.');
      return;
    }
    setFile(picked);
    setPreview(URL.createObjectURL(picked));
    setStatus('idle');
  }

  async function submit() {
    if (!file) return;
    setStatus('uploading');
    setError(null);
    setResult(null);
    const form = new FormData();
    form.append('image', file);
    form.append('kind', kind);
    try {
      setResult(await uploadQuickCheck(form));
      setStatus('done');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }

  const level = result ? LEVEL[result.level] ?? LEVEL.medium : null;

  return (
    <FeatureScreen
      title="Gửi hóa đơn / sao kê"
      subtitle="Tải ảnh để KHOANDA kiểm tra giúp bạn."
      active="shield"
    >
      <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1">
        <p className="text-[21px] font-bold text-ink">Ảnh này là gì?</p>
        <p className="text-[13px] text-muted">Chọn loại tài liệu rồi tải ảnh chụp hoặc ảnh màn hình.</p>
      </div>

      <div className="flex gap-2">
        {KINDS.map((k) => (
          <button
            key={k.value}
            type="button"
            onClick={() => setKind(k.value)}
            className={`flex-1 rounded-xl p-[11px] text-[13px] font-bold ${
              kind === k.value ? 'bg-mauve text-white' : 'bg-lav text-brand'
            }`}
          >
            {k.label}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="flex min-h-[140px] flex-col items-center justify-center gap-2 rounded-2xl bg-lav p-3.5"
      >
        {preview ? (
          <img src={preview} alt="Ảnh đã chọn" className="max-h-[220px] rounded-xl object-contain" />
        ) : (
          <>
            <span className="text-[14px] font-semibold text-brand">↑ Chọn ảnh</span>
            <span className="text-[10px] text-muted">PNG, JPG, WebP · Tối đa 5 MB</span>
          </>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT.join(',')}
        className="hidden"
        onChange={onPick}
      />

      {error && <p className="text-[12px] text-danger">{error}</p>}

      <button
        type="button"
        onClick={submit}
        disabled={!file || status === 'uploading'}
        className="rounded-xl bg-mauve p-[13px] text-[14px] font-bold text-white disabled:opacity-50"
      >
        {status === 'uploading' ? 'Đang phân tích…' : 'Gửi và phân tích'}
      </button>

      <p className="text-[10px] text-muted">
        AI có thể nhầm. Hãy kiểm tra trước khi quyết định.
      </p>
      </div>

      <div className="flex flex-col gap-3.5">
      {result && level && (
        <div className={`flex flex-col gap-2 rounded-2xl p-4 ${level.box}`}>
          <div className={`flex items-center justify-between text-[10px] font-semibold ${level.tone}`}>
            <span>! {level.text}</span>
            <span className="font-bold">{result.riskScore}/100</span>
          </div>
          <p className="text-[14px] text-ink">{result.explanation}</p>

          {result.extracted?.merchantName && (
            <p className="text-[12px] text-ink">Đơn vị: {result.extracted.merchantName}</p>
          )}
          {typeof result.extracted?.amount === 'number' && (
            <p className="text-[12px] text-ink">Số tiền: {vnd.format(result.extracted.amount)} đ</p>
          )}
          {result.scamMatch && (
            <p className="text-[12px] text-ink">Giống với: {result.scamMatch.title}</p>
          )}
          {result.reasons?.map((r) => (
            <p key={r.code} className="text-[12px] text-danger">
              • {r.message}
            </p>
          ))}
        </div>
      )}

      </div>
    </FeatureScreen>
  );
}
