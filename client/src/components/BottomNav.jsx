import { Link } from 'react-router-dom';
import useIsDesktop from './useIsDesktop.js';
import iconHome from '../assets/figma/nav-home.svg';
import iconWallet from '../assets/figma/nav-wallet.svg';
import iconChart from '../assets/figma/nav-chart.svg';
import iconShield from '../assets/figma/nav-shield.svg';

const items = [
  { key: 'home', label: 'Trang chủ', to: '/home', icon: iconHome },
  { key: 'wallet', label: 'Sổ chi tiêu', to: '/f/1', icon: iconWallet },
  { key: 'chart', label: 'Kế hoạch', to: '/f/3', icon: iconChart },
  { key: 'shield', label: 'An toàn', to: '/f/5', icon: iconShield },
];

// Bottom tab bar shared by all screens. `active` is the key of the highlighted tab.
export default function BottomNav({ active }) {
  const isDesktop = useIsDesktop();
  // On desktop the page uses the text nav in DesktopHeader instead.
  if (isDesktop) return null;
  return (
    <div className="shrink-0 border-t border-line bg-white px-5 pb-3 pt-2.5">
      <nav className="flex items-center justify-between">
        {items.map((item) => {
          const isActive = item.key === active;
          return (
            <Link
              key={item.key}
              to={item.to}
              className="flex w-20 flex-col items-center gap-[3px]"
            >
              <img src={item.icon} alt="" className="size-[21px]" />
              <span
                className={`text-[10px] leading-[1.35] ${
                  isActive ? 'font-bold text-brand' : 'text-muted'
                }`}
              >
                {item.label}
              </span>
            </Link>
          );
        })}
      </nav>
      <div className="mx-auto mt-2 h-1 w-[110px] rounded-[2px] bg-ink" />
    </div>
  );
}
