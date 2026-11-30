import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import jsQR from 'jsqr';
import FeatureScreen from '../components/FeatureScreen.jsx';
import { parseVietQr, toTransferParams } from '../vietqr.js';

// Đọc một chuỗi QR: trả về tham số điền sẵn cho F5, hoặc null kèm lý do
function readCode(text) {
  const qr = parseVietQr(text);
  if (!qr) return { error: 'Mã này không phải mã chuyển khoản VietQR. Thử mã khác.' };
  const params = toTransferParams(qr);
  if (!params) return { error: `Ngân hàng (mã ${qr.bin}) chưa được hỗ trợ.` };
  return { params };
}

// Quét mã VietQR bằng camera (hoặc chọn ảnh chụp mã), rồi chuyển sang F5 với thông tin đã điền sẵn.
export default function ScanQr() {
  const navigate = useNavigate();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [status, setStatus] = useState('Đang mở camera…');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let stream = null;
    let timer = null;
    let done = false;

    function go(params) {
      done = true;
      navigate(`/f/5?${new URLSearchParams(params).toString()}`);
    }

    function tick() {
      if (done) return;
      if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
        if (code?.data) {
          const res = readCode(code.data);
          if (res.params) return go(res.params);
          setError(new Error(res.error));
        }
      }
      timer = setTimeout(tick, 150);
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(new Error('Trình duyệt này không mở được camera. Hãy chọn ảnh mã QR bên dưới.'));
        setStatus('');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (done) return stream.getTracks().forEach((t) => t.stop());
        video.srcObject = stream;
        await video.play();
        setStatus('Đưa mã QR vào khung');
        tick();
      } catch {
        setError(new Error('Không mở được camera. Kiểm tra quyền truy cập camera, hoặc chọn ảnh mã QR bên dưới.'));
        setStatus('');
      }
    }

    start();
    return () => {
      done = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [navigate]);

  // Chọn ảnh chụp mã QR khi không có camera hoặc muốn dùng ảnh có sẵn
  async function onPickImage(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = canvasRef.current;
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(data.data, data.width, data.height);
      if (!code?.data) throw new Error('Không tìm thấy mã QR trong ảnh. Thử ảnh rõ hơn.');
      const res = readCode(code.data);
      if (!res.params) throw new Error(res.error);
      navigate(`/f/5?${new URLSearchParams(res.params).toString()}`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <FeatureScreen title="Quét mã chuyển khoản" subtitle="Quét mã VietQR để điền sẵn người nhận." active="home">
      <div className="flex flex-col gap-3.5">
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-ink">
        <video ref={videoRef} playsInline muted className="size-full object-cover" />
        <div className="pointer-events-none absolute inset-[18%] rounded-2xl border-2 border-white/80" />
      </div>
      <canvas ref={canvasRef} className="hidden" />

      </div>

      <div className="flex flex-col gap-3.5">
      {status && <p className="text-center text-[13px] font-semibold text-brand">{status}</p>}
      {error && <p className="text-[12px] text-danger">{error.message}</p>}

      <label
        className={`flex cursor-pointer flex-col gap-1 rounded-2xl bg-lav p-3.5 ${busy ? 'opacity-60' : ''}`}
      >
        <span className="text-[14px] font-semibold text-brand">↑ Chọn ảnh mã QR</span>
        <span className="text-[10px] text-muted">{busy ? 'Đang đọc mã…' : 'JPG, PNG, WebP'}</span>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          disabled={busy}
          onChange={onPickImage}
        />
      </label>

      <Link to="/f/5" className="text-center text-[13px] font-semibold text-brand">
        Nhập thông tin thủ công →
      </Link>
      </div>
    </FeatureScreen>
  );
}
