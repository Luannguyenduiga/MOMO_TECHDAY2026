import { Link, useLocation } from 'react-router-dom';
import Phone from './Phone.jsx';
import useIsDesktop from './useIsDesktop.js';
import { DesktopFeatureMenu, DesktopUserActions } from './DesktopActions.jsx';
import mascot from '../assets/figma/landing-mascot.svg';

// Same destinations as the phone BottomNav, shown as plain text (no icons).
export const desktopNavItems = [
  { key: 'home', label: 'Trang chủ', to: '/home' },
  { key: 'wallet', label: 'Sổ chi tiêu', to: '/f/1' },
  { key: 'chart', label: 'Kế hoạch', to: '/f/3' },
  { key: 'shield', label: 'An toàn', to: '/f/5' },
];

// Top bar on desktop, the same on every screen: koala logo on the left,
// nav and the Tính năng menu in the middle, notification bell and avatar on the right.
// Tab nav đang chọn, suy ra từ đường dẫn hiện tại (để mọi trang đều sáng đúng mục).
// Trả về undefined nếu trang không thuộc tab nào; khi đó dùng prop `active`.
function activeFromPath(pathname) {
  if (pathname === '/home' || pathname === '/explore' || pathname === '/scan-qr') return 'home';
  const m = pathname.match(/^\/f\/(\d+)$/);
  if (!m) return undefined;
  const n = Number(m[1]);
  if (n === 4 || n === 9) return 'home';
  if (n === 1) return 'wallet';
  if (n === 2 || n === 3) return 'chart';
  return 'shield';
}

export function DesktopHeader({ active }) {
  const { pathname } = useLocation();
  const current = activeFromPath(pathname) ?? active;
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
      <div className="flex h-[72px] w-full items-center justify-between gap-4 px-6 xl:grid xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] xl:px-10">
        <Link to="/home" className="flex items-center gap-2.5 justify-self-start">
          <img src={mascot} alt="" aria-hidden="true" className="h-8 w-6" />
          <span className="hidden text-[20px] font-bold tracking-[-0.4px] text-brand xl:inline">
            KHOANDA
          </span>
        </Link>
        <nav className="flex items-center gap-4 whitespace-nowrap xl:justify-self-center xl:gap-6">
          {desktopNavItems.map((item) => {
            const isActive = item.key === current;
            return (
              <Link
                key={item.key}
                to={item.to}
                aria-current={isActive ? 'page' : undefined}
                className={`text-[14px] xl:text-[15px] transition hover:text-brand ${
                  isActive ? 'font-bold text-brand' : 'font-semibold text-muted'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <DesktopFeatureMenu />
        </nav>
        <div className="justify-self-end">
          <DesktopUserActions />
        </div>
      </div>
    </header>
  );
}

// Full screen frame: the phone frame on mobile, a centred page with the shared desktop header on desktop.
// Children should include the phone BottomNav/StatusBar, which hide themselves on desktop.
export function ScreenFrame({ active, children }) {
  const isDesktop = useIsDesktop();

  if (!isDesktop) return <Phone>{children}</Phone>;

  return (
    <div className="flex min-h-screen flex-col bg-white font-app text-ink">
      <DesktopHeader active={active} />
      <div className="mx-auto flex w-full max-w-[1100px] flex-1 flex-col">{children}</div>
    </div>
  );
}
