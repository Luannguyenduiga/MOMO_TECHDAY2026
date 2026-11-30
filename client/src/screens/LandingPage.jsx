import { Link } from 'react-router-dom';
import Phone, { StatusBar } from '../components/Phone.jsx';
import mascot from '../assets/figma/landing-mascot.svg';
import blob from '../assets/figma/landing-blob.svg';
import LandingDesktop from './LandingDesktop.jsx';

// Landing page: phone layout below the md breakpoint, desktop layout from md up.
export default function LandingPage() {
  return (
    <>
      <div className="md:hidden">
        <LandingMobile />
      </div>
      <div className="hidden md:block">
        <LandingDesktop />
      </div>
    </>
  );
}

// Landing screen laid out to match the Figma "Landing page" frame (390 x 844).
function LandingMobile() {
  return (
    <Phone>
      <StatusBar tone="white" />

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Lavender blobs from the design, top and bottom */}
        <img
          src={blob}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -left-[60px] -top-[70px] w-[420px] max-w-none"
        />
        <img
          src={blob}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-[40px] -left-[110px] w-[420px] max-w-none rotate-180"
        />

        {/* Mascot and wordmark, centred */}
        <div className="relative flex flex-1 flex-col items-center justify-center pb-24">
          <img src={mascot} alt="Linh vật KHOANDA" className="h-[250px] w-[192px]" />
          <h1 className="mt-6 text-[48px] font-bold leading-none tracking-[-0.96px] text-[#694c9f]">
            KHOANDA
          </h1>
        </div>

        {/* Entry buttons and version */}
        <div className="relative flex flex-col gap-3 px-6 pb-10">
          <Link
            to="/login"
            className="rounded-xl border border-brand bg-white py-3.5 text-center text-[16px] font-bold text-brand transition hover:bg-lav"
          >
            Đăng nhập
          </Link>
          <Link
            to="/register"
            className="rounded-xl bg-mauve py-3.5 text-center text-[16px] font-bold text-white shadow-[0_8px_20px_rgba(105,81,143,0.25)] transition hover:bg-[#5b4380]"
          >
            Đăng ký
          </Link>
          <Link to="/explore" className="mt-1 text-center text-[13px] font-semibold text-brand">
            Dùng thử với dữ liệu mẫu →
          </Link>
          <p className="mt-2 text-center text-[12px] text-[rgba(97,97,97,0.8)]">App Version 12.1.2</p>
        </div>
      </div>
    </Phone>
  );
}
