import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { getMe, getNotifications } from '../api.js';
import Avatar from './Avatar.jsx';
import bell from '../assets/figma/bell.svg';
import actionTransfer from '../assets/figma/action-transfer.svg';
import actionAssistant from '../assets/figma/action-assistant.svg';
import actionScanQr from '../assets/figma/action-scan-qr.svg';
import actionMore from '../assets/figma/action-more.svg';
import glyphBill from '../assets/figma/glyph-bill.svg';
import actionSmartWallet from '../assets/figma/action-smart-wallet.svg';
import EmptyKoala from './EmptyKoala.jsx';

// Thao tác nhanh: dùng cho hàng nút trên điện thoại và menu Tính năng trên desktop.
export const quickActions = [
  { label: 'Chuyển tiền', icon: actionTransfer, to: '/f/5' },
  {
    label: 'Soi hóa đơn',
    icon: actionMore,
    glyph: glyphBill,
    glyphClass: 'h-[25px] w-[18px]',
    to: '/f/11',
  },
  { label: 'Hỏi AI', icon: actionAssistant, to: '/f/4' },
  { label: 'Quét QR', icon: actionScanQr, to: '/scan-qr' },
  { label: 'Smart Wallet', icon: actionSmartWallet, to: '/explore' },
];

// Đóng popup khi bấm ra ngoài vùng ref.
function useCloseOnOutside(ref, open, close) {
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!ref.current?.contains(e.target)) close();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [ref, open, close]);
}

// Tính năng nằm giữa thanh trên cùng (desktop).
// Màn hình rộng (xl trở lên): hiện đủ các mục ra thanh. Màn hình hẹp: gom vào menu "Tính năng".
export function DesktopFeatureMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = () => setOpen(false);
  useCloseOnOutside(ref, open, close);
  const { pathname } = useLocation();

  return (
    <>
      <div className="hidden items-center gap-6 xl:flex">
        {quickActions.map((action) => {
          // Mục đang mở (đúng trang) được đổi sang màu tím và in đậm
          const isCurrent = pathname === action.to;
          return (
            <Link
              key={action.label}
              to={action.to}
              aria-current={isCurrent ? 'page' : undefined}
              className={`whitespace-nowrap text-[14px] xl:text-[15px] transition hover:text-brand ${
                isCurrent ? 'font-bold text-brand' : 'font-semibold text-muted'
              }`}
            >
              {action.label}
            </Link>
          );
        })}
      </div>
      <div ref={ref} className="relative xl:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-1 whitespace-nowrap text-[14px] font-semibold text-muted transition hover:text-brand xl:text-[15px]"
      >
        Tính năng
        <span aria-hidden="true" className="text-[11px]">
          {open ? '▲' : '▼'}
        </span>
      </button>
      {open && (
        <div
          role="menu"
          className="absolute left-1/2 top-full z-30 mt-3 w-[260px] -translate-x-1/2 rounded-2xl bg-white p-2 shadow-xl"
        >
          {quickActions.map((action) => {
            const body = (
              <>
                <div className="relative size-[32px] shrink-0">
                  <img src={action.icon} alt="" className="size-[32px]" />
                  {action.glyph && (
                    <img
                      src={action.glyph}
                      alt=""
                      className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${action.glyphClass}`}
                    />
                  )}
                </div>
                <span className="text-[14px] font-semibold text-ink">{action.label}</span>
              </>
            );
            const cls = 'flex items-center gap-3 rounded-xl p-2.5 transition hover:bg-lav';
            return action.to ? (
              <Link key={action.label} role="menuitem" to={action.to} onClick={close} className={cls}>
                {body}
              </Link>
            ) : (
              <div key={action.label} role="menuitem" className={cls}>
                {body}
              </div>
            );
          })}
        </div>
      )}
      </div>
    </>
  );
}

// Chuông thông báo và avatar ở góc phải thanh trên cùng (desktop).
export function DesktopUserActions() {
  const [me, setMe] = useState(null);
  const [open, setOpen] = useState(false);
  const [notifs, setNotifs] = useState(null);
  const ref = useRef(null);
  const close = () => setOpen(false);
  useCloseOnOutside(ref, open, close);

  useEffect(() => {
    getMe().then(setMe).catch(() => setMe(null));
  }, []);

  // Tải thông báo lần đầu khi mở popup
  useEffect(() => {
    if (open && notifs === null) {
      getNotifications().then(setNotifs).catch(() => setNotifs([]));
    }
  }, [open, notifs]);

  return (
    <div className="flex items-center gap-2">
      <div ref={ref} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Thông báo"
          aria-expanded={open}
          className="flex size-[38px] items-center justify-center rounded-full bg-lav"
        >
          <img src={bell} alt="" className="size-[20px]" />
        </button>
        {open && (
          <div className="absolute right-0 top-full z-30 mt-3 w-[290px] rounded-2xl bg-white p-3 shadow-xl">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[14px] font-bold text-ink">Thông báo</p>
              <Link to="/notifications" onClick={close} className="text-[11px] font-semibold text-mauve">
                Xem tất cả
              </Link>
            </div>
            {notifs === null && <p className="text-[12px] text-muted">Đang tải…</p>}
            {notifs?.length === 0 && <EmptyKoala compact>Chưa có thông báo nào.</EmptyKoala>}
            <div className="flex max-h-[260px] flex-col gap-2 overflow-y-auto">
              {notifs?.slice(0, 5).map((n) => (
                <div key={n.id} className={`rounded-xl p-2.5 ${n.read ? 'bg-soft' : 'bg-lav'}`}>
                  <p className="text-[12px] font-semibold text-ink">{n.title}</p>
                  <p className="text-[11px] text-muted">{n.body}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <Link to="/profile" aria-label="Hồ sơ và cài đặt" className="size-[46px] rounded-full">
        <Avatar name={me?.name} seed={me?.id} size={46} />
      </Link>
    </div>
  );
}
