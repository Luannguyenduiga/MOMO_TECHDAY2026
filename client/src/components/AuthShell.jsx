import Phone, { StatusBar } from './Phone.jsx';

// Khung trang cho đăng nhập, đăng ký và các trang tài khoản: header tím nhạt, nội dung cuộn, không có thanh điều hướng.
export default function AuthShell({ title, subtitle, onBack, children }) {
  return (
    <Phone>
      <StatusBar />
      <header className="shrink-0 bg-lav px-[22px] pb-3.5 pt-2">
        {onBack && (
          <button type="button" onClick={onBack} className="mb-1 text-[13px] font-bold text-brand">
            ‹ Quay lại
          </button>
        )}
        <h1 className="text-[25px] font-bold leading-[1.35] text-ink">{title}</h1>
        {subtitle && <p className="text-[12px] leading-[1.35] text-brand">{subtitle}</p>}
      </header>
      <main className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-5 py-[18px]">
        {children}
      </main>
    </Phone>
  );
}

export const inputClass =
  'w-full rounded-xl bg-soft p-3 text-[14px] text-ink outline-none ring-brand focus:ring-2';

export const primaryButtonClass =
  'w-full rounded-xl bg-mauve p-[13px] text-center text-[14px] font-bold text-white disabled:opacity-50';

export function Field({ label, children }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[12px] font-semibold text-muted">{label}</span>
      {children}
    </label>
  );
}

export function ErrorText({ children }) {
  if (!children) return null;
  return <p className="text-[12px] text-danger">{children}</p>;
}
