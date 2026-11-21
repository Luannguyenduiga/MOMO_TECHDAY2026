import { Prisma, PrismaClient, TxType } from '@prisma/client';
import { categorize } from '../common/categorize';

/**
 * Sinh tài khoản mẫu "Minh": khoảng 3 tháng giao dịch, tính lùi từ `now`,
 * kèm kịch bản "làm nhiệm vụ" diễn ra trong hôm nay.
 * Dùng cho cả `pnpm seed` (tài khoản đăng nhập cố định) và `/auth/demo`
 * (mỗi phiên một user mới, dữ liệu luôn khớp với ngày giám khảo thử).
 */

// ===== Người nhận cố định – dùng lại trong luật rủi ro và test =====

export const MOM = {
  name: 'NGUYEN THI HOA',
  account: '0901234567',
  bank: 'VCB',
};

export const SCAM_ACCOUNTS = {
  //Kịch bản làm nhiệm vụ: hôm nay đã chuyển 500k → 2tr/
  task: { name: 'TRAN THI B', account: '0987654321', bank: 'MB' },
  //Kịch bản đầu tư lợi nhuận cao: đã có 2 báo cáo cộng đồng /
  invest: {
    name: 'CONG TY DAU TU AN PHAT',
    account: '1903456789',
    bank: 'TCB',
  },
} as const;

//Báo cáo cộng đồng nạp sẵn (reporterId = null). /
export const COMMUNITY_REPORTS = [
  {
    recipientAccount: SCAM_ACCOUNTS.invest.account,
    description:
      'Mời đầu tư lợi nhuận 30%/ngày, nạp 5 triệu xong không rút được tiền.',
  },
  {
    recipientAccount: SCAM_ACCOUNTS.invest.account,
    description:
      'Nhóm Telegram hướng dẫn đầu tư, đòi đóng phí rút tiền rồi chặn liên lạc.',
  },
];

export const DEMO_OPENING_BALANCE = 12_000_000;
export const DEMO_MONTHLY_BUDGET = 14_000_000;
/** Số dư tối thiểu cuối kỳ, để demo chuyển 8 triệu không bị INSUFFICIENT_BALANCE */
const MIN_FINAL_BALANCE = 15_000_000;
const VN_OFFSET_MS = 7 * 3600_000;

//Tiện ích//

//RNG có seed để dữ liệu giống nhau giữa các lần chạy (mulberry32)./
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Party = { name: string; account: string; bank: string };
type TxInput = {
  type: TxType;
  amount: number;
  party: Party;
  note: string;
  at: Date;
};

export async function createDemoAccount(
  prisma: PrismaClient | Prisma.TransactionClient,
  opts: {
    email: string;
    passwordHash: string;
    name?: string;
    isDemo: boolean;
    now?: Date;
  },
) {
  const now = opts.now ?? new Date();
  const rand = rng(20261121);
  const int = (min: number, max: number) =>
    Math.floor(min + rand() * (max - min + 1));
  const pick = <T>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
  const round = (n: number, step = 1000) => Math.round(n / step) * step;

  // Ngày "hôm nay" theo giờ Việt Nam
  const vnNow = new Date(now.getTime() + VN_OFFSET_MS);
  const todayY = vnNow.getUTCFullYear();
  const todayM = vnNow.getUTCMonth();
  const todayD = vnNow.getUTCDate();
  /** Thời điểm theo giờ VN, `dayOffset` = số ngày trước hôm nay */
  const vnAt = (dayOffset: number, hour: number, minute = int(0, 59)) =>
    new Date(
      Date.UTC(todayY, todayM, todayD - dayOffset, hour, minute) - VN_OFFSET_MS,
    );

  const txs: TxInput[] = [];
  const add = (t: TxInput) => {
    if (t.at.getTime() < now.getTime()) txs.push(t);
  };

  const food = [
    { name: 'HIGHLANDS COFFEE', note: 'Highlands', min: 35, max: 75 },
    { name: 'PHUC LONG', note: 'tra sua', min: 45, max: 85 },
    { name: 'COM TAM CALI', note: 'com trua', min: 40, max: 70 },
    { name: 'GRABFOOD', note: 'GrabFood', min: 60, max: 180 },
    { name: 'SHOPEEFOOD', note: 'ShopeeFood', min: 50, max: 160 },
    { name: 'CIRCLE K', note: 'Circle K', min: 20, max: 90 },
    { name: 'BANH MI HUYNH HOA', note: 'banh mi', min: 30, max: 70 },
  ] as const;
  const strangers: Party[] = [
    { name: 'LE VAN TUAN', account: '0356789012', bank: 'ACB' },
    { name: 'PHAM THU HA', account: '0123456789', bank: 'VPB' },
    { name: 'DO MINH KHOA', account: '19034567123', bank: 'TCB' },
    { name: 'VO THI LAN', account: '0779123456', bank: 'BIDV' },
    { name: 'HOANG ANH DUC', account: '0388765432', bank: 'MB' },
  ];
  const friend: Party = {
    name: 'NGUYEN QUOC BAO',
    account: '0934111222',
    bank: 'VCB',
  };
  const merchant = (name: string): Party => ({
    name,
    // Mỗi cửa hàng một mã riêng, để CategoryOverride theo counterpartyAccount không áp lên cửa hàng khác
    account: `MC_${name.replace(/[^A-Z0-9]+/g, '_')}`,
    bank: 'MOMO',
  });

  // Từ ngày 1 của tháng cách đây 3 tháng đến hôm nay, để các tháng cũ đủ ngày
  const days = Math.round(
    (Date.UTC(todayY, todayM, todayD) - Date.UTC(todayY, todayM - 3, 1)) /
      86_400_000,
  );
  for (let d = days; d >= 0; d--) {
    const date = new Date(Date.UTC(todayY, todayM, todayD - d));
    const dom = date.getUTCDate();
    const dow = date.getUTCDay();

    // Thu nhập: lương ngày 5
    if (dom === 5)
      add({
        type: 'in',
        amount: 15_000_000,
        party: {
          name: 'CONG TY TNHH MINH PHAT',
          account: '0071000123456',
          bank: 'VCB',
        },
        note: 'Luong thang',
        at: vnAt(d, 9),
      });

    // Định kỳ hằng tháng
    if (dom === 6)
      add({
        type: 'out',
        amount: 3_000_000,
        party: MOM,
        note: 'Con gui me',
        at: vnAt(d, 20),
      });
    if (dom === 8)
      add({
        type: 'out',
        amount: 260_000,
        party: merchant('NETFLIX'),
        note: 'Netflix',
        at: vnAt(d, 7),
      });
    if (dom === 20)
      add({
        type: 'out',
        amount: 59_000,
        party: merchant('SPOTIFY'),
        note: 'Spotify Premium',
        at: vnAt(d, 7),
      });
    if (dom === 10)
      add({
        type: 'out',
        amount: round(int(380, 720) * 1000),
        party: merchant('EVN HCMC - DIEN LUC'),
        note: 'Tien dien',
        at: vnAt(d, 19),
      });
    if (dom === 12)
      add({
        type: 'out',
        amount: round(int(90, 180) * 1000),
        party: merchant('CAP NUOC SAWACO'),
        note: 'Tien nuoc',
        at: vnAt(d, 19),
      });
    if (dom === 15)
      add({
        type: 'out',
        amount: 220_000,
        party: merchant('FPT TELECOM'),
        note: 'Internet',
        at: vnAt(d, 19),
      });

    // Ăn uống: 1–2 lần mỗi ngày
    const meals = int(1, 2);
    for (let i = 0; i < meals; i++) {
      const f = pick(food);
      add({
        type: 'out',
        amount: round(int(f.min, f.max) * 1000),
        party: merchant(f.name),
        note: f.note,
        at: vnAt(d, pick([7, 8, 12, 13, 18, 19, 21])),
      });
    }

    // Đi lại: khoảng 4 ngày một tuần
    if (dow >= 1 && dow <= 5 && rand() < 0.8)
      add({
        type: 'out',
        amount: round(int(25, 120) * 1000),
        party: merchant('GRAB'),
        note: 'Grab',
        at: vnAt(d, pick([7, 8, 17, 18])),
      });

    // Mua sắm: khoảng 1 lần mỗi tuần
    if (rand() < 0.12)
      add({
        type: 'out',
        amount: round(int(99, 600) * 1000),
        party: merchant('SHOPEE'),
        note: 'Thanh toan Shopee',
        at: vnAt(d, pick([12, 21, 22])),
      });

    // Sức khoẻ: thỉnh thoảng
    if (rand() < 0.03)
      add({
        type: 'out',
        amount: round(int(80, 450) * 1000),
        party: merchant('NHA THUOC LONG CHAU'),
        note: 'Mua thuoc',
        at: vnAt(d, 18),
      });

    // Chuyển cho người lạ: luôn ≤ 1,5 triệu (để luật AMOUNT_UNUSUAL có trung vị)
    if (rand() < 0.07)
      add({
        type: 'out',
        amount: round(int(150, 1500) * 1000, 10_000),
        party: pick(strangers),
        note: pick(['chuyen tien', 'tien an', 'tra tien ve', 'gop qua']),
        at: vnAt(d, pick([10, 14, 20])),
      });

    // Bạn trả tiền
    if (rand() < 0.04)
      add({
        type: 'in',
        amount: round(int(100, 600) * 1000, 10_000),
        party: friend,
        note: 'tra tien an',
        at: vnAt(d, 21),
      });
  }

  // ===== Kịch bản làm nhiệm vụ (hôm nay, cách đây vài giờ) =====
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000);
  const task = SCAM_ACCOUNTS.task;
  txs.push(
    {
      type: 'in',
      amount: 50_000,
      party: task,
      note: 'hoa hong nhiem vu 1',
      at: hoursAgo(3.5),
    },
    {
      type: 'out',
      amount: 500_000,
      party: task,
      note: 'nap nhiem vu',
      at: hoursAgo(3),
    },
    {
      type: 'out',
      amount: 2_000_000,
      party: task,
      note: 'nap nhiem vu',
      at: hoursAgo(1),
    },
  );

  // ===== Số dư =====
  const net = txs.reduce(
    (s, t) => s + (t.type === 'in' ? t.amount : -t.amount),
    0,
  );
  const opening = Math.max(DEMO_OPENING_BALANCE, MIN_FINAL_BALANCE - net);
  const balance = opening + net;

  const user = await prisma.user.create({
    data: {
      email: opts.email,
      passwordHash: opts.passwordHash,
      name: opts.name ?? 'Minh',
      isDemo: opts.isDemo,
      balance,
      monthlyBudget: DEMO_MONTHLY_BUDGET,
    },
  });

  await prisma.transaction.createMany({
    data: txs.map((t) => ({
      userId: user.id,
      type: t.type,
      amount: t.amount,
      counterpartyName: t.party.name,
      counterpartyAccount: t.party.account,
      counterpartyBank: t.party.bank,
      note: t.note,
      category: t.type === 'in' ? 'other' : categorize(t.party.name, t.note),
      categorySource: 'rule',
      createdAt: t.at,
    })),
  });

  return { user, transactionCount: txs.length };
}
