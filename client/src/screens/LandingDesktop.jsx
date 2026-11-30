import { Link } from 'react-router-dom';
import mascot from '../assets/figma/landing-mascot.svg';
import blob from '../assets/figma/landing-blob.svg';

// Desktop version of the landing page (shown from the md breakpoint up).
export default function LandingDesktop() {
  return (
    <div className="font-app min-h-screen bg-white text-ink">
      <header className="sticky top-0 z-10 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-[72px] max-w-[1200px] items-center justify-between px-10">
          <div className="flex items-center gap-2.5">
            <img src={mascot} alt="" aria-hidden="true" className="h-8 w-6" />
            <span className="text-[20px] font-bold tracking-[-0.4px] text-brand">KHOANDA</span>
          </div>
          <nav className="flex items-center gap-8 text-[15px] font-semibold text-muted">
            <a href="#tinh-nang" className="hover:text-brand">Tính năng</a>
            <a href="#bao-mat" className="hover:text-brand">Bảo mật</a>
            <a href="#hoi-dap" className="hover:text-brand">Hỏi đáp</a>
          </nav>
          <div className="flex items-center gap-3">
            <Link
              to="/login"
              className="rounded-xl border border-brand bg-white px-5 py-2.5 text-[15px] font-bold text-brand transition hover:bg-lav"
            >
              Đăng nhập
            </Link>
            <Link
              to="/register"
              className="rounded-xl bg-mauve px-5 py-2.5 text-[15px] font-bold text-white shadow-[0_8px_20px_rgba(105,81,143,0.25)] transition hover:bg-[#5b4380]"
            >
              Đăng ký
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden bg-lav">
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
          <div className="relative mx-auto grid max-w-[1200px] items-center gap-12 px-10 py-24 lg:grid-cols-2">
            <div>
              <p className="text-[13px] font-bold uppercase tracking-[1.6px] text-mauve">
                Tài chính thông minh
              </p>
              <h1 className="mt-4 text-[56px] font-bold leading-[1.05] tracking-[-1.2px] text-[#694c9f]">
                Quản lý tiền.
                <br />
                Giữ bình an.
              </h1>
              <p className="mt-6 max-w-[520px] text-[18px] leading-[1.6] text-muted">
                Một nơi cho chi tiêu, tiết kiệm và kiểm tra giao dịch. AI ghi chép giúp bạn, còn quyết định
                luôn nằm trong tay bạn.
              </p>
              <div className="mt-10 flex flex-wrap items-center gap-4">
                <Link
                  to="/register"
                  className="rounded-xl bg-mauve px-7 py-3.5 text-[16px] font-bold text-white shadow-[0_8px_20px_rgba(105,81,143,0.25)] transition hover:bg-[#5b4380]"
                >
                  Đăng ký miễn phí
                </Link>
                <Link
                  to="/explore"
                  className="rounded-xl border border-brand bg-white px-7 py-3.5 text-[16px] font-bold text-brand transition hover:bg-lav"
                >
                  Dùng thử với dữ liệu mẫu →
                </Link>
              </div>
            </div>

            <div className="flex justify-center">
              <img src={mascot} alt="Linh vật KHOANDA" className="h-[400px] w-[307px] drop-shadow-xl" />
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="tinh-nang" className="mx-auto max-w-[1200px] px-10 py-24">
          <h2 className="text-center text-[36px] font-bold tracking-[-0.6px] text-ink">
            Một nơi cho mọi việc tiền bạc
          </h2>
          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {[
              ['Sổ chi tiêu tự động', 'AI ghi chép và phân loại giao dịch, bạn chỉ cần xác nhận.'],
              ['Ngân sách & mục tiêu', 'Đặt kế hoạch theo tháng và theo dõi tiến độ rõ ràng.'],
              ['Kiểm trước khi chuyển', 'Cảnh báo sớm khi một giao dịch có dấu hiệu bất thường.'],
            ].map(([title, body]) => (
              <div key={title} className="rounded-2xl border border-line bg-soft p-8">
                <h3 className="text-[19px] font-bold text-ink">{title}</h3>
                <p className="mt-3 text-[15px] leading-[1.6] text-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Security */}
        <section id="bao-mat" className="bg-soft">
          <div className="mx-auto grid max-w-[1200px] items-center gap-12 px-10 py-24 lg:grid-cols-2">
            <div>
              <h2 className="text-[36px] font-bold tracking-[-0.6px] text-ink">An tâm mỗi ngày</h2>
              <p className="mt-5 text-[17px] leading-[1.7] text-muted">
                Xác thực bằng Face ID trước khi gửi tiền, két an toàn với thời gian chờ có thể điều chỉnh và
                cảnh báo khi có dấu hiệu lừa đảo.
              </p>
            </div>
            <div className="rounded-2xl bg-white p-10 shadow-sm">
              <p className="text-[13px] font-bold uppercase tracking-[1.4px] text-mauve">Két an toàn</p>
              <p className="mt-3 text-[32px] font-bold text-ink">Tổng số dư két</p>
              <p className="mt-2 text-[14px] text-muted">Thời gian chờ có thể đặt 1 giờ, 24 giờ hoặc 48 giờ.</p>
            </div>
          </div>
        </section>

        {/* Entry banner */}
        <section className="mx-auto max-w-[1200px] px-10 py-24 text-center">
          <h2 className="text-[36px] font-bold tracking-[-0.6px] text-ink">Sẵn sàng bắt đầu?</h2>
          <p className="mt-4 text-[17px] text-muted">Tạo tài khoản trong vài phút, hoặc thử ngay với dữ liệu mẫu.</p>
          <div className="mt-10 flex justify-center gap-4">
            <Link
              to="/register"
              className="rounded-xl bg-mauve px-7 py-3.5 text-[16px] font-bold text-white transition hover:bg-[#5b4380]"
            >
              Đăng ký
            </Link>
            <Link
              to="/explore"
              className="rounded-xl border border-brand bg-white px-7 py-3.5 text-[16px] font-bold text-brand transition hover:bg-lav"
            >
              Dùng thử
            </Link>
          </div>
        </section>
      </main>

      <footer id="hoi-dap" className="border-t border-line">
        <div className="mx-auto flex max-w-[1200px] flex-col items-center justify-between gap-3 px-10 py-8 text-[13px] text-muted md:flex-row">
          <span className="font-bold text-brand">KHOANDA</span>
          <span>App Version 12.1.2</span>
        </div>
      </footer>
    </div>
  );
}
