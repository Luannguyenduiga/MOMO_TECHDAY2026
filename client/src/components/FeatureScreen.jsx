import Phone, { StatusBar } from './Phone.jsx';
import BottomNav from './BottomNav.jsx';
import spark from '../assets/figma/spark.svg';

// Shared layout for the feature screens: lavender header, scrollable body, bottom nav.
// `overlay`: popup phủ cả khung điện thoại (không cuộn theo nội dung).
export default function FeatureScreen({ title, subtitle, icon = spark, active = 'home', overlay, children }) {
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
