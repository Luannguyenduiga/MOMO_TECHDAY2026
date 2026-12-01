import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusBar } from '../components/Phone.jsx';
import { ScreenFrame } from '../components/DesktopShell.jsx';
import useIsDesktop from '../components/useIsDesktop.js';
import BottomNav from '../components/BottomNav.jsx';
import { getMe, getNotifications, getTransactions, getWallet } from '../api.js';
import Avatar from '../components/Avatar.jsx';
import { CATEGORY_NAME, loadWeeks } from '../weekly.js';
import bell from '../assets/figma/bell.svg';
import cardUnion from '../assets/figma/card-union.svg';
import plusIcon from '../assets/figma/plus.svg';
import { quickActions } from '../components/quickActions.js';
import amazon from '../assets/figma/amazon.svg';
import EmptyKoala from '../components/EmptyKoala.jsx';

// `icon` is the 43px circle; `glyph` is the white-ish symbol drawn centred on top of it.
const vnd = new Intl.NumberFormat('vi-VN');

// Số tạm để xem trước giao diện khi chưa có số dư thật từ API. Xoá khi nối xong.
const PLACEHOLDER_BALANCE = 8450000;

function formatDate(iso) {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(iso));
}

// Lấy số dư và vài giao dịch mới nhất từ backend.
function useHomeData() {
  const [state, setState] = useState({
    wallet: null,
    transactions: [],
    error: null,
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;
    Promise.all([getWallet(), getTransactions()])
      .then(([wallet, txs]) => {
        if (!cancelled)
          setState({
            wallet,
            transactions: txs.slice(0, 3),
            error: null,
            loading: false,
          });
      })
      .catch((error) => {
        if (!cancelled) setState((s) => ({ ...s, error, loading: false }));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}

export default function Home() {
  const { wallet, transactions, error, loading } = useHomeData();
  const [showBalance, setShowBalance] = useState(false);
  const [week, setWeek] = useState(null);
  useEffect(() => {
    loadWeeks()
      .then(setWeek)
      .catch(() => setWeek(null));
  }, []);
  // Nhóm thay đổi nhiều nhất so với tuần trước (theo số tiền)
  const driver = week?.categories
    .map((c) => ({ ...c, diff: c.amount - c.prevAmount }))
    .filter((c) => c.diff !== 0)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))[0];
  const [me, setMe] = useState(null);
  useEffect(() => {
    getMe()
      .then(setMe)
      .catch(() => setMe(null));
  }, []);
  const [bellOpen, setBellOpen] = useState(false);
  const [notifs, setNotifs] = useState(null);

  // Tải thông báo lần đầu khi mở popup
  useEffect(() => {
    if (bellOpen && notifs === null) {
      getNotifications()
        .then(setNotifs)
        .catch(() => setNotifs([]));
    }
  }, [bellOpen, notifs]);

  // Nút thông báo và avatar: trên desktop nằm ở thanh trên cùng, trên điện thoại nằm trong phần chào
  const isDesktop = useIsDesktop();
  // Desktop: link tổng kết nhảy xuống khối tổng kết dưới phần ngân sách (/f/3). Mobile giữ /f/2.
  const summaryHref = isDesktop ? '/f/3#tong-ket' : '/f/2';
  const bellButton = (
    <button
      type="button"
      onClick={() => setBellOpen((v) => !v)}
      aria-label="Thông báo"
      aria-expanded={bellOpen}
      className={
        isDesktop
          ? 'flex size-[38px] items-center justify-center rounded-full bg-lav'
          : 'absolute right-[84px] top-[30px] flex size-[38px] items-center justify-center rounded-full bg-white/70'
      }
    >
      <img src={bell} alt="" className="size-[20px]" />
    </button>
  );
  const avatarLink = (
    <Link
      to="/profile"
      aria-label="Hồ sơ và cài đặt"
      className={
        isDesktop
          ? 'size-[46px] rounded-full'
          : 'absolute right-[22px] top-[26px] size-[46px] rounded-full'
      }
    >
      <Avatar name={me?.name} seed={me?.id} size={46} />
    </Link>
  );

  return (
    <ScreenFrame active="home">
      <StatusBar />

      <div className="flex-1 overflow-y-auto md:grid md:flex-none md:grid-cols-2 md:items-start md:gap-x-8 md:gap-y-6 md:px-10 md:pb-10 md:pt-6">
        {/* Greeting header */}
        <section className="relative h-[150px] overflow-hidden bg-lav md:col-span-2 md:h-[190px] md:rounded-3xl">
          <div className="absolute -top-10 left-1/2 h-[170px] w-[420px] -translate-x-1/2 rounded-[50%] bg-[#e9e0f5]" />
          <div className="absolute left-[22px] top-[26px] md:left-10 md:top-10">
            <h1 className="text-[22px] font-bold leading-[normal] tracking-[-0.44px] text-[#333] md:text-[34px] md:tracking-[-0.8px]">
              Chào {me?.name ? me.name.trim().split(/\s+/).pop() : '…'}
            </h1>
            <p className="mt-1 text-[12px] leading-[normal] text-mauve md:mt-2 md:text-[15px]">
              Tài chính rõ ràng. An tâm mỗi ngày.
            </p>
          </div>
          {!isDesktop && (
            <>
              {bellButton}
              {avatarLink}
            </>
          )}
        </section>

        {/* Balance card with pink backdrop */}
        <section className="relative mx-4 mt-2 h-[190px] md:col-start-1 md:row-start-2 md:mx-0 md:mt-0 md:h-[200px]">
          <img
            src={cardUnion}
            alt=""
            className="absolute -right-2 top-2 h-[150px] w-[280px] rotate-[-7deg] opacity-90"
          />
          <div className="absolute inset-x-0 top-[22px] h-[155px] overflow-hidden rounded-[29px] bg-mauve shadow-[0_5px_5px_rgba(152,131,193,0.18)]">
            <div className="absolute left-[28px] top-[34px] flex items-center gap-2">
              <p className="text-[14px] font-semibold leading-[14px] text-[#fffbfb]">Tổng số dư</p>
              <Link
                to="/topup"
                aria-label="Nạp tiền"
                className="flex items-center justify-center"
              >
                <img src={plusIcon} alt="" className="size-[20px]" />
              </Link>
            </div>
            {showBalance ? (
              <p className="absolute bottom-[22px] right-[24px] text-[20px] font-semibold text-[rgba(255,251,251,0.99)]">
                {`${vnd.format(wallet?.balance ?? PLACEHOLDER_BALANCE)} đ`}
              </p>
            ) : (
              <p className="absolute bottom-[26px] right-[24px] text-[14px] font-normal tracking-[2px] text-[rgba(255,251,251,0.99)]">
                ••••••••
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowBalance((v) => !v)}
              aria-label={showBalance ? 'Ẩn số dư' : 'Hiện số dư'}
              aria-pressed={showBalance}
              className="absolute bottom-[20px] left-[20px] flex size-[28px] items-center justify-center rounded-full text-white"
            >
              {showBalance ? (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              ) : (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M2 9.5q10 7.5 20 0" />
                  <path d="M6 12.5l-1.5 2.2M12 14.5v2.6M18 12.5l1.5 2.2" />
                </svg>
              )}
            </button>
          </div>
        </section>

        {/* Quick actions */}
        <section className="mx-[19px] mt-6 flex justify-between md:hidden">
          {quickActions.map((action) => {
            const content = (
              <>
                <div className="relative size-[43px]">
                  <img src={action.icon} alt="" className="size-[43px]" />
                  {action.glyph && (
                    <img
                      src={action.glyph}
                      alt=""
                      className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${action.glyphClass}`}
                    />
                  )}
                  {action.glyphText && (
                    <span className="absolute inset-0 flex items-center justify-center text-[24px] font-bold leading-none text-white">
                      {action.glyphText}
                    </span>
                  )}
                </div>
                <span className="whitespace-nowrap text-[10px] text-[#454545]">{action.label}</span>
              </>
            );
            const className = 'flex w-[64px] flex-col items-center gap-1.5';
            return action.to ? (
              <Link key={action.label} to={action.to} className={className}>
                {content}
              </Link>
            ) : (
              <div key={action.label} className={className}>
                {content}
              </div>
            );
          })}
        </section>

        {/* Tổng kết tuần này (F2) */}
        <section className="mt-6 px-[19px] md:col-start-1 md:row-start-3 md:mt-0 md:px-0">
          <div className="flex items-center justify-between">
            <h2 className="text-[21px] font-semibold tracking-[-0.42px] text-[rgba(51,51,51,0.94)]">
              Tổng kết tuần này
            </h2>
            <Link to={summaryHref} className="text-[11px] font-semibold text-mauve">
              Xem tất cả
            </Link>
          </div>
          <Link to={summaryHref} className="mt-3 flex flex-col gap-1 rounded-2xl bg-lav p-4">
            {week ? (
              <>
                <p className="text-[14px] font-semibold text-ink">
                  Bạn đã chi {vnd.format(week.total)} đ
                  {week.prevTotal > 0
                    ? `, ${week.total < week.prevTotal ? 'ít' : 'nhiều'} hơn tuần trước ${vnd.format(
                        Math.abs(week.total - week.prevTotal),
                      )} đ (${Math.abs(week.changePct)}%).`
                    : '.'}
                </p>
                {driver && (
                  <p className="text-[12px] text-muted">
                    {CATEGORY_NAME[driver.category] ?? driver.category}{' '}
                    {driver.diff < 0 ? 'giảm' : 'tăng'} {vnd.format(Math.abs(driver.diff))} đ so với
                    tuần trước.
                  </p>
                )}
              </>
            ) : (
              <p className="text-[12px] text-muted">Đang tổng kết…</p>
            )}
          </Link>
        </section>

        {/* Transactions */}
        <section className="mt-6 px-4 pb-4 md:col-start-2 md:row-start-2 md:row-span-2 md:mt-0 md:h-fit md:rounded-2xl md:border md:border-line md:bg-white md:p-6">
          <div className="flex items-center justify-between px-[3px]">
            <h2 className="text-[21px] font-semibold tracking-[-0.42px] text-[rgba(51,51,51,0.94)]">
              Giao dịch
            </h2>
            <Link to="/f/1" className="text-[11px] font-semibold text-mauve">
              Xem tất cả
            </Link>
          </div>
          {error && (
            <p className="mt-3 rounded-[10px] bg-blush p-[15px] text-[12px] text-[#eb6055]">
              Không tải được dữ liệu: {error.message}
            </p>
          )}
          {!error && loading && <p className="mt-3 text-[12px] text-mauve">Đang tải giao dịch…</p>}
          {transactions.map((tx) => {
            const isOut = tx.type === 'out';
            return (
              <div
                key={tx.id}
                className="mt-3 flex items-center gap-3 rounded-[10px] bg-blush p-[15px]"
              >
                <img src={amazon} alt="" className="size-7" />
                <div className="flex-1">
                  <p className="text-[16px] font-semibold text-[#454545]">
                    {tx.counterparty?.name ?? tx.note ?? 'Giao dịch'}
                  </p>
                  <p className="text-[9px] text-[#b784b7]">
                    {formatDate(tx.createdAt)} &nbsp; {tx.note ?? ''}
                  </p>
                </div>
                <p
                  className={`text-[14px] font-semibold ${
                    isOut ? 'text-[#eb6055]' : 'text-[#2e9e5b]'
                  }`}
                >
                  {isOut ? '-' : '+'}
                  {vnd.format(tx.amount)} đ
                </p>
              </div>
            );
          })}
        </section>
      </div>

      {bellOpen && (
        <>
          <button
            type="button"
            aria-label="Đóng thông báo"
            onClick={() => setBellOpen(false)}
            className={`${isDesktop ? 'fixed' : 'absolute'} inset-0 z-20 cursor-default`}
          />
          <div
            className={`${
              isDesktop
                ? 'fixed right-[max(24px,calc(50%-530px))] top-[84px]'
                : 'absolute right-[16px] top-[120px]'
            } z-30 w-[290px] rounded-2xl bg-white p-3 shadow-xl`}
          >
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[14px] font-bold text-ink">Thông báo</p>
              <Link to="/notifications" className="text-[11px] font-semibold text-mauve">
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
        </>
      )}

      <BottomNav active="home" />
    </ScreenFrame>
  );
}
