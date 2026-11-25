import { useEffect, useState } from 'react';
import Phone, { StatusBar } from '../components/Phone.jsx';
import BottomNav from '../components/BottomNav.jsx';
import { getTransactions, getWallet } from '../api.js';
import avatarProfile from '../assets/figma/avatar-profile.png';
import avatarMark from '../assets/figma/avatar-mark.png';
import avatarSelena from '../assets/figma/avatar-selena.png';
import avatarPriya from '../assets/figma/avatar-priya.png';
import avatarPeter from '../assets/figma/avatar-peter.png';
import visa from '../assets/figma/visa.svg';
import plus from '../assets/figma/plus.svg';
import cardUnion from '../assets/figma/card-union.svg';
import actionTransfer from '../assets/figma/action-transfer.svg';
import actionVoucher from '../assets/figma/action-voucher.svg';
import actionSend from '../assets/figma/action-send.svg';
import actionMore from '../assets/figma/action-more.svg';
import glyphBill from '../assets/figma/glyph-bill.svg';
import glyphMore from '../assets/figma/glyph-more.svg';
import amazon from '../assets/figma/amazon.svg';

// `icon` is the 43px circle; `glyph` is the white-ish symbol drawn centred on top of it.
const quickActions = [
  { label: 'Transfer', icon: actionTransfer },
  { label: 'Bill', icon: actionMore, glyph: glyphBill, glyphClass: 'h-[25px] w-[18px]' },
  { label: 'Voucher', icon: actionVoucher },
  { label: 'Send', icon: actionSend },
  { label: 'More', icon: actionMore, glyph: glyphMore, glyphClass: 'size-[18px]' },
];

const contacts = [
  { name: 'Mark Antony', avatar: avatarMark },
  { name: 'Selena Martinis', avatar: avatarSelena },
  { name: 'Priya Walks', avatar: avatarPriya },
  { name: 'Peter Antony', avatar: avatarPeter },
];

const vnd = new Intl.NumberFormat('vi-VN');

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
  const [state, setState] = useState({ wallet: null, transactions: [], error: null, loading: true });

  useEffect(() => {
    let cancelled = false;
    Promise.all([getWallet(), getTransactions()])
      .then(([wallet, txs]) => {
        if (!cancelled) setState({ wallet, transactions: txs.slice(0, 3), error: null, loading: false });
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

  return (
    <Phone>
      <StatusBar />

      <div className="flex-1 overflow-y-auto">
        {/* Greeting header */}
        <section className="relative h-[150px] overflow-hidden bg-lav">
          <div className="absolute -top-10 left-1/2 h-[170px] w-[420px] -translate-x-1/2 rounded-[50%] bg-[#e9e0f5]" />
          <div className="absolute left-[22px] top-[26px]">
            <h1 className="text-[22px] font-bold leading-[normal] tracking-[-0.44px] text-[#333]">
              Hi Shehan
            </h1>
            <p className="mt-1 text-[12px] leading-[normal] text-mauve">
              Invest Smarter, Not Harder.
            </p>
          </div>
          <img
            src={avatarProfile}
            alt=""
            className="absolute right-[22px] top-[26px] size-[46px] rounded-full"
          />
          <img
            src={plus}
            alt=""
            className="absolute left-4 top-[127px] size-[25px]"
          />
        </section>

        {/* Balance card with pink backdrop */}
        <section className="relative mx-4 mt-2 h-[190px]">
          <img
            src={cardUnion}
            alt=""
            className="absolute -right-2 top-2 h-[150px] w-[280px] rotate-[-7deg] opacity-90"
          />
          <div className="absolute inset-x-0 top-[22px] h-[155px] overflow-hidden rounded-[29px] bg-mauve shadow-[0_5px_5px_rgba(152,131,193,0.18)]">
            <img src={visa} alt="VISA" className="absolute left-[28px] top-[34px] h-[14px]" />
            <div className="absolute bottom-[26px] left-[24px] text-white">
              <p className="text-[11px] font-semibold tracking-[-0.22px] text-[#fffbfb]">
                Total balance
              </p>
              <p className="mt-2 text-[16px] font-semibold text-[rgba(255,251,251,0.99)]">
                {wallet ? `${vnd.format(wallet.balance)} đ` : loading ? '...' : '—'}
              </p>
            </div>
            <p className="absolute bottom-[26px] right-[24px] text-[10px] font-semibold text-white">
              •••••• 0928
            </p>
          </div>
        </section>

        {/* Quick actions */}
        <section className="mx-[19px] mt-6 flex justify-between">
          {quickActions.map((action) => (
            <div key={action.label} className="flex w-[52px] flex-col items-center gap-1.5">
              <div className="relative size-[43px]">
                <img src={action.icon} alt="" className="size-[43px]" />
                {action.glyph && (
                  <img
                    src={action.glyph}
                    alt=""
                    className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${action.glyphClass}`}
                  />
                )}
              </div>
              <span className="text-[10px] text-[#454545]">{action.label}</span>
            </div>
          ))}
        </section>

        {/* Send money */}
        <section className="mt-6 px-[19px]">
          <div className="flex items-center justify-between">
            <h2 className="text-[21px] font-semibold tracking-[-0.42px] text-[rgba(51,51,51,0.94)]">
              Send money
            </h2>
            <a href="#" className="text-[11px] font-semibold text-mauve">
              See all
            </a>
          </div>
          <div className="mt-3 flex justify-between">
            {contacts.map((c) => (
              <div
                key={c.name}
                className="flex h-[118px] w-[81px] flex-col items-center rounded-[15px] bg-[rgba(218,218,218,0.61)] pt-[17px]"
              >
                <img src={c.avatar} alt="" className="size-[46px] rounded-full" />
                <p className="mt-2 w-[70px] truncate text-center text-[10px] font-bold text-[#454545]">
                  {c.name}
                </p>
                <p className="mt-1 text-[12px] font-bold text-mauve">$69.55</p>
              </div>
            ))}
          </div>
        </section>

        {/* Transactions */}
        <section className="mt-6 px-4 pb-4">
          <div className="flex items-center justify-between px-[3px]">
            <h2 className="text-[21px] font-semibold tracking-[-0.42px] text-[rgba(51,51,51,0.94)]">
              Transaction
            </h2>
            <a href="#" className="text-[11px] font-semibold text-mauve">
              See all
            </a>
          </div>
          {error && (
            <p className="mt-3 rounded-[10px] bg-blush p-[15px] text-[12px] text-[#eb6055]">
              Không tải được dữ liệu: {error.message}
            </p>
          )}
          {!error && loading && (
            <p className="mt-3 text-[12px] text-mauve">Đang tải giao dịch…</p>
          )}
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

      <BottomNav active="home" />
    </Phone>
  );
}
