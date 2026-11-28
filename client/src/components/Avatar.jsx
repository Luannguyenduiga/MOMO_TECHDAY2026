// Avatar mặc định: chữ cái đầu của tên trên nền màu cố định theo tài khoản.
const PALETTE = ['#8e7ab5', '#c17184', '#5f8fb8', '#4f9a84', '#c48a4a', '#7a6aa8', '#b35f8a', '#6b8e4e'];

// Băm chuỗi thành số không âm, để cùng một tài khoản luôn có cùng màu
function hash(str) {
  let h = 0;
  for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

// Lấy chữ cái đầu của từ đầu và từ cuối (tên Việt: họ ... tên)
function initialsOf(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

export default function Avatar({ name, seed, size = 46, className = '' }) {
  const key = seed || name || 'khoanda';
  const color = PALETTE[hash(key) % PALETTE.length];
  return (
    <div
      role="img"
      aria-label={name ? `Ảnh đại diện của ${name}` : 'Ảnh đại diện'}
      className={`flex shrink-0 items-center justify-center rounded-full font-bold text-white ${className}`}
      style={{ backgroundColor: color, width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {initialsOf(name)}
    </div>
  );
}
