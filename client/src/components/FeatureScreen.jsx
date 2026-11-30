import Phone, { StatusBar } from './Phone.jsx';
import BottomNav from './BottomNav.jsx';
import { DesktopHeader } from './DesktopShell.jsx';
import useIsDesktop from './useIsDesktop.js';
import spark from '../assets/figma/spark.svg';

// Shared layout for the feature screens: lavender header, scrollable body, bottom nav.
// On desktop (md and up) the same content uses a page layout with a koala header,
// the body in two columns and a text-only nav bar in the header.
// `overlay`: popup phủ cả khung điện thoại (không cuộn theo nội dung).
export default function FeatureScreen({ title, subtitle, icon = spark, active = 'home', overlay, children }) {
  const isDesktop = useIsDesktop();

  if (isDesktop) {
    return (
      <div className="relative flex min-h-screen flex-col bg-white font-app text-ink">
        <DesktopHeader active={active} />
        <section className="bg-lav">
          <div className="mx-auto flex max-w-[1100px] items-center justify-between px-10 py-10">
            <div>
              <h1 className="text-[40px] font-bold leading-[1.2] tracking-[-0.6px] text-ink">{title}</h1>
              {subtitle && <p className="mt-2 text-[16px] leading-[1.5] text-brand">{subtitle}</p>}
            </div>
            <img src={icon} alt="" className="size-[32px]" />
          </div>
        </section>
        <main className="mx-auto grid w-full max-w-[1100px] flex-1 content-start items-start gap-6 px-10 py-10 md:grid-cols-2">
          {children}
        </main>
        {overlay}
      </div>
    );
  }

  return (
    <Phone>
      <StatusBar />
      <header className="shrink-0 bg-lav px-[22px] pb-3.5 pt-2">
        <div className="flex items-center justify-between">
          <h1 className="text-[25px] font-bold leading-[1.35] text-ink">{title}</h1>
          <img src={icon} alt="" className="size-[22px]" />
        </div>
        {subtitle && <p className="text-[12px] leading-[1.35] text-brand">{subtitle}</p>}
      </header>
      <main className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-5 py-[18px]">
        {children}
      </main>
      <BottomNav active={active} />
      {overlay}
    </Phone>
  );
}
