import useIsDesktop from './useIsDesktop.js';

// Phone-sized screen frame (390 x 844 in Figma). Full width on small screens.
export default function Phone({ children }) {
  return (
    <div className="flex min-h-screen items-start justify-center bg-neutral-200 sm:py-8">
      <div className="relative flex h-dvh w-full max-w-[390px] flex-col overflow-hidden bg-white font-app sm:h-[844px] sm:rounded-phone sm:shadow-xl">
        {children}
      </div>
    </div>
  );
}

// Status bar: the Figma design includes a faux 9:41 clock pill.
export function StatusBar({ tone = 'light' }) {
  const isDesktop = useIsDesktop();
  if (isDesktop) return null;
  return (
    <div
      className={`flex h-[44px] shrink-0 items-center justify-between px-[22px] ${
        tone === 'light' ? 'bg-lav' : 'bg-white'
      }`}
    >
      <span className="flex h-[20px] w-[42px] items-center justify-center rounded-[10px] bg-ink text-[11px] font-bold text-white">
        9:41
      </span>
    </div>
  );
}
