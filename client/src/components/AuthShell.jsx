import Phone, { StatusBar } from './Phone.jsx';
import useIsDesktop from './useIsDesktop.js';
import { DesktopHeader } from './DesktopShell.jsx';
import mascot from '../assets/figma/landing-mascot.svg';
import blob from '../assets/figma/landing-blob.svg';

// Khung trang cho đăng nhập, đăng ký và các trang tài khoản: header tím nhạt, nội dung cuộn, không có thanh điều hướng.
// Trên desktop: thẻ nội dung căn giữa. `withNav`: hiện thanh điều hướng desktop (trang trong app).
// `wide`: thẻ rộng hơn cho trang nhiều nội dung.
export default function AuthShell({ title, subtitle, onBack, children, withNav = false, active, wide = false }) {
  const isDesktop = useIsDesktop();

  if (isDesktop) {
    return (
      <div className="relative flex min-h-screen flex-col overflow-hidden bg-lav font-app text-ink">
        {/* Hoạ tiết lavender giống phần hero của landing page */}
        <img
          src={blob}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -left-[140px] -top-[120px] w-[620px] max-w-none opacity-80"
        />
        <img
          src={blob}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-[160px] -right-[120px] w-[560px] max-w-none rotate-180 opacity-70"
        />
        {withNav ? (
          <DesktopHeader active={active} />
        ) : (
          <header className="border-b border-line bg-white">
            <div className="flex h-[72px] items-center gap-2.5 px-10">
              <img src={mascot} alt="" aria-hidden="true" className="h-8 w-6" />
              <span className="text-[20px] font-bold tracking-[-0.4px] text-brand">KHOANDA</span>
            </div>
          </header>
        )}
        <div className="relative flex flex-1 items-center justify-center px-6 py-16">
          <div className={`w-full rounded-3xl bg-white shadow-xl ${wide ? 'max-w-[760px]' : 'max-w-[520px]'}`}>
            <header className="rounded-t-3xl bg-lav px-10 pb-7 pt-8">
              {onBack && (
                <button type="button" onClick={onBack} className="mb-3 text-[14px] font-bold text-brand">
                  ‹ Quay lại
                </button>
              )}
              <h1 className="text-[40px] font-bold leading-[1.1] tracking-[-0.8px] text-[#694c9f]">{title}</h1>
              {subtitle && <p className="mt-3 text-[18px] leading-[1.6] text-muted">{subtitle}</p>}
            </header>
            <div className="flex flex-col gap-4 px-8 py-7">{children}</div>
          </div>
        </div>
      </div>
    );
  }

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
