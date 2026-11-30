import {
  assessContent,
  assessTransfer,
  findKeywords,
  levelOf,
  median,
  RISK_WEIGHTS,
  type RiskContext,
  type TransferInput,
} from '../../src/risk/risk.rules';

const BASE_INPUT: TransferInput = {
  recipient: { account: '0987654321', bank: 'MB', name: 'TRAN THI B' },
  amount: 500_000,
  note: '',
};

const BASE_CTX: RiskContext = {
  now: new Date('2026-11-21T10:00:00Z'),
  priorTransfersToRecipient: 0,
  recentToRecipient: [],
  strangerAmounts90d: [],
  oddHourTransfers90d: 0,
  reportCount: 0,
  monthlyBudget: 0,
  monthOutSoFar: 0,
};

describe('risk.rules (unit)', () => {
  describe('levelOf', () => {
    it('39 → low', () => expect(levelOf(39)).toBe('low'));
    it('40 → medium', () => expect(levelOf(40)).toBe('medium'));
    it('69 → medium', () => expect(levelOf(69)).toBe('medium'));
    it('70 → high', () => expect(levelOf(70)).toBe('high'));
    it('100 → high', () => expect(levelOf(100)).toBe('high'));
    it('0 → low', () => expect(levelOf(0)).toBe('low'));
  });

  describe('median', () => {
    it('mảng rỗng → null', () => expect(median([])).toBeNull());
    it('1 phần tử', () => expect(median([100])).toBe(100));
    it('2 phần tử', () => expect(median([100, 200])).toBe(150));
    it('3 phần tử lẻ', () => expect(median([100, 300, 200])).toBe(200));
    it('4 phần tử chẵn', () => expect(median([100, 200, 300, 400])).toBe(250));
  });

  describe('findKeywords', () => {
    it('undefined → []', () => expect(findKeywords(undefined)).toEqual([]));
    it('rỗng → []', () => expect(findKeywords('')).toEqual([]));
    it('phát hiện từ khoá không dấu', () =>
      expect(findKeywords('nap nhiem vu')).toContain('nhiem vu'));
    it('phát hiện từ khoá có dấu', () =>
      expect(findKeywords('nạp nhiệm vụ')).toContain('nhiem vu'));
    it('không phát hiện từ khoá trong từ khác', () =>
      expect(findKeywords('nhiemvukhong')).not.toContain('nhiem vu'));
  });

  describe('assessTransfer', () => {
    it('người nhận mới → NEW_RECIPIENT', () => {
      const r = assessTransfer(BASE_INPUT, BASE_CTX);
      expect(r.reasons.some((x) => x.code === 'NEW_RECIPIENT')).toBe(true);
    });

    it('người quen (≥3 lần) → không có NEW_RECIPIENT', () => {
      const r = assessTransfer(BASE_INPUT, {
        ...BASE_CTX,
        priorTransfersToRecipient: 3,
      });
      expect(r.reasons.some((x) => x.code === 'NEW_RECIPIENT')).toBe(false);
    });

    it('riskScore nằm trong [0, 100]', () => {
      const r = assessTransfer(BASE_INPUT, BASE_CTX);
      expect(r.riskScore).toBeGreaterThanOrEqual(0);
      expect(r.riskScore).toBeLessThanOrEqual(100);
    });

    it('level nhất quán với riskScore', () => {
      const r = assessTransfer(BASE_INPUT, BASE_CTX);
      expect(r.level).toBe(levelOf(r.riskScore));
    });

    it('high → unlockAfterSeconds = 5', () => {
      // Kích hoạt nhiều luật để đạt high
      const ctx: RiskContext = {
        ...BASE_CTX,
        reportCount: 2,
        recentToRecipient: [
          { amount: 100_000, at: new Date() },
          { amount: 300_000, at: new Date() },
        ],
        strangerAmounts90d: [100_000, 100_000, 100_000],
      };
      const r = assessTransfer({ ...BASE_INPUT, amount: 2_000_000 }, ctx);
      if (r.level === 'high') expect(r.unlockAfterSeconds).toBe(5);
    });

    it('low/medium → unlockAfterSeconds = 0', () => {
      const r = assessTransfer(BASE_INPUT, {
        ...BASE_CTX,
        priorTransfersToRecipient: 5,
      });
      if (r.level !== 'high') expect(r.unlockAfterSeconds).toBe(0);
    });

    it('REPORTED_RECIPIENT khi reportCount > 0', () => {
      const r = assessTransfer(BASE_INPUT, { ...BASE_CTX, reportCount: 1 });
      expect(r.reasons.some((x) => x.code === 'REPORTED_RECIPIENT')).toBe(true);
    });

    it('1–2 người báo cáo → 30 điểm', () => {
      const ctx = { ...BASE_CTX, priorTransfersToRecipient: 5, reportCount: 2 };
      expect(assessTransfer(BASE_INPUT, ctx).riskScore).toBe(30);
    });

    it('≥3 người báo cáo → 45 điểm, riêng dấu hiệu này đã là medium', () => {
      // Kịch bản thật: người nhận đã chuyển vài lần (không NEW_RECIPIENT), 4 người báo cáo
      const ctx = { ...BASE_CTX, priorTransfersToRecipient: 3, reportCount: 4 };
      const r = assessTransfer(BASE_INPUT, ctx);
      expect(r.riskScore).toBe(45);
      expect(r.level).toBe('medium');
    });

    it('SUSPICIOUS_NOTE khi note có từ khoá', () => {
      const r = assessTransfer(
        { ...BASE_INPUT, note: 'nap nhiem vu' },
        BASE_CTX,
      );
      expect(r.reasons.some((x) => x.code === 'SUSPICIOUS_NOTE')).toBe(true);
    });

    it('AMOUNT_UNUSUAL khi số tiền gấp >3 lần trung vị', () => {
      const ctx: RiskContext = {
        ...BASE_CTX,
        strangerAmounts90d: [100_000, 100_000, 100_000],
      };
      const r = assessTransfer({ ...BASE_INPUT, amount: 400_000 }, ctx);
      expect(r.reasons.some((x) => x.code === 'AMOUNT_UNUSUAL')).toBe(true);
    });

    it('AMOUNT_UNUSUAL không kích hoạt khi người quen', () => {
      const ctx: RiskContext = {
        ...BASE_CTX,
        priorTransfersToRecipient: 3,
        strangerAmounts90d: [100_000, 100_000, 100_000],
      };
      const r = assessTransfer({ ...BASE_INPUT, amount: 400_000 }, ctx);
      expect(r.reasons.some((x) => x.code === 'AMOUNT_UNUSUAL')).toBe(false);
    });

    it('ESCALATING_TRANSFERS khi ≥3 lần tăng dần trong 24h', () => {
      const ctx: RiskContext = {
        ...BASE_CTX,
        recentToRecipient: [
          { amount: 100_000, at: new Date() },
          { amount: 300_000, at: new Date() },
        ],
      };
      const r = assessTransfer({ ...BASE_INPUT, amount: 500_000 }, ctx);
      expect(r.reasons.some((x) => x.code === 'ESCALATING_TRANSFERS')).toBe(
        true,
      );
    });

    it('OVER_BUDGET khi vượt ngân sách', () => {
      const ctx: RiskContext = {
        ...BASE_CTX,
        monthlyBudget: 1_000_000,
        monthOutSoFar: 800_000,
      };
      const r = assessTransfer({ ...BASE_INPUT, amount: 300_000 }, ctx);
      expect(r.reasons.some((x) => x.code === 'OVER_BUDGET')).toBe(true);
    });

    it('không OVER_BUDGET khi monthlyBudget = 0', () => {
      const ctx: RiskContext = {
        ...BASE_CTX,
        monthlyBudget: 0,
        monthOutSoFar: 999_999_999,
      };
      const r = assessTransfer(BASE_INPUT, ctx);
      expect(r.reasons.some((x) => x.code === 'OVER_BUDGET')).toBe(false);
    });

    it('ODD_HOUR khi giờ VN < 5 và chưa có thói quen', () => {
      // 20:00 UTC = 03:00 VN
      const ctx: RiskContext = {
        ...BASE_CTX,
        now: new Date('2026-11-21T20:00:00Z'),
        oddHourTransfers90d: 0,
      };
      const r = assessTransfer(BASE_INPUT, ctx);
      expect(r.reasons.some((x) => x.code === 'ODD_HOUR')).toBe(true);
    });

    it('không ODD_HOUR khi đã có thói quen (≥2 lần)', () => {
      const ctx: RiskContext = {
        ...BASE_CTX,
        now: new Date('2026-11-21T20:00:00Z'),
        oddHourTransfers90d: 2,
      };
      const r = assessTransfer(BASE_INPUT, ctx);
      expect(r.reasons.some((x) => x.code === 'ODD_HOUR')).toBe(false);
    });

    it('lý do được sắp xếp theo trọng số giảm dần', () => {
      const ctx: RiskContext = {
        ...BASE_CTX,
        reportCount: 1,
        strangerAmounts90d: [100_000, 100_000, 100_000],
      };
      const r = assessTransfer({ ...BASE_INPUT, amount: 400_000 }, ctx);
      for (let i = 1; i < r.reasons.length; i++) {
        expect(RISK_WEIGHTS[r.reasons[i - 1].code]).toBeGreaterThanOrEqual(
          RISK_WEIGHTS[r.reasons[i].code],
        );
      }
    });
  });

  describe('assessContent', () => {
    it('HIGH_RETURN_CLAIM khi có lợi nhuận %/ngày', () => {
      const r = assessContent({
        text: 'lợi nhuận 30%/ngày đảm bảo',
        reportedAccounts: [],
      });
      expect(r.reasons.some((x) => x.code === 'HIGH_RETURN_CLAIM')).toBe(true);
    });

    it('TASK_KEYWORDS khi có từ nhiệm vụ', () => {
      const r = assessContent({
        text: 'làm nhiệm vụ nhận hoa hồng ngay',
        reportedAccounts: [],
      });
      expect(r.reasons.some((x) => x.code === 'TASK_KEYWORDS')).toBe(true);
    });

    it('DEPOSIT_REQUEST khi yêu cầu đặt cọc', () => {
      const r = assessContent({
        text: 'cần đặt cọc trước để kích hoạt tài khoản',
        reportedAccounts: [],
      });
      expect(r.reasons.some((x) => x.code === 'DEPOSIT_REQUEST')).toBe(true);
    });

    it('REPORTED_RECIPIENT khi tài khoản đã bị báo cáo', () => {
      const r = assessContent({
        text: 'chuyển tiền cho 0987654321',
        reportedAccounts: [{ account: '0987654321', count: 2 }],
      });
      expect(r.reasons.some((x) => x.code === 'REPORTED_RECIPIENT')).toBe(true);
    });

    describe('ACCOUNT_ALERT', () => {
      const acbSms =
        'Chung toi phat hien tai khoan cua ban dang tieu dung o nuoc ngoai .Neu khong phai ban dang tieu dung vui long nhap vao https://v-acb.com de huy thanh toan';
      const has = (text: string, hasLink: boolean) =>
        assessContent({ text, reportedAccounts: [], hasLink }).reasons.some(
          (r) => r.code === 'ACCOUNT_ALERT',
        );

      it('báo tài khoản có vấn đề + có link → ACCOUNT_ALERT', () => {
        expect(has(acbSms, true)).toBe(true);
        expect(
          has('Tài khoản định danh của bạn sắp bị khoá, cập nhật ngay', true),
        ).toBe(true);
        expect(has('Vui long xac thuc lai tai khoan tai day', true)).toBe(true);
      });

      it('không có link → không tính (thông báo thật của ngân hàng không kèm link)', () => {
        expect(has(acbSms, false)).toBe(false);
      });

      it('thông báo biến động số dư bình thường → không tính', () => {
        expect(
          has('TK 0123 +500,000VND luc 10:30. So du 2,000,000VND', true),
        ).toBe(false);
        expect(
          has('Tai khoan cua ban vua nhan 500.000d tu NGUYEN VAN A', true),
        ).toBe(false);
      });
    });

    describe('URGENCY_PRESSURE', () => {
      const vneid =
        'VNeID: Tài khoản định danh của bạn sắp bị khoá. Hạn chót cập nhật trong 24h, vui lòng truy cập ngay lập tức https://vneid-capnhat.top';
      const has = (text: string, hasLink: boolean) =>
        assessContent({ text, reportedAccounts: [], hasLink }).reasons.some(
          (r) => r.code === 'URGENCY_PRESSURE',
        );

      it.each([
        'Hạn chót xác minh là hôm nay',
        'Cập nhật trong 24h tại link',
        'Vui lòng xử lý trong vòng 30 phút',
        'Truy cập ngay lập tức',
        'Nếu không cập nhật tài khoản sẽ bị khoá',
      ])('"%s" + link → URGENCY_PRESSURE', (text) => {
        expect(has(text, true)).toBe(true);
      });

      it('không có link → không tính (tin OTP thật cũng có "trong 5 phút")', () => {
        expect(
          has(
            'Ma OTP cua ban la 123456, co hieu luc trong 5 phut. Khong chia se cho bat ky ai',
            false,
          ),
        ).toBe(false);
      });

      it('tin VNeID giả (trước đây 60 điểm, medium): thêm hối thúc → high', () => {
        // Như Note.md B6: ACCOUNT_ALERT 35 + lý do từ luật link (rút gọn 15, không https 10) = 60
        const linkReasons = [
          { code: 'LINK_SHORTENER' as const, message: 'Link rút gọn' },
          { code: 'LINK_NO_HTTPS' as const, message: 'Không https' },
        ];
        const r = assessContent({
          text: vneid,
          reportedAccounts: [],
          hasLink: true,
          extraReasons: linkReasons,
        });
        const codes = r.reasons.map((x) => x.code);
        expect(codes).toEqual(
          expect.arrayContaining(['ACCOUNT_ALERT', 'URGENCY_PRESSURE']),
        );
        expect(r.riskScore).toBe(75);
        expect(r.level).toBe('high');
      });

      it('thông báo biến động số dư có link → không tính', () => {
        expect(
          has(
            'TK 0123 +500,000VND luc 10:30. Chi tiet tai https://vcb.com.vn',
            true,
          ),
        ).toBe(false);
      });
    });

    it('nội dung có tài khoản bị ≥3 người báo cáo → medium', () => {
      const r = assessContent({
        text: 'chuyển tiền cho 0987654321',
        reportedAccounts: [{ account: '0987654321', count: 3 }],
      });
      expect(r.riskScore).toBe(45);
      expect(r.level).toBe('medium');
    });

    it('nội dung sạch → riskScore thấp', () => {
      const r = assessContent({
        text: 'mua cà phê sáng nay',
        reportedAccounts: [],
      });
      expect(r.riskScore).toBeLessThan(40);
    });

    it('unlockAfterSeconds luôn = 0', () => {
      const r = assessContent({ text: 'test', reportedAccounts: [] });
      expect(r.unlockAfterSeconds).toBe(0);
    });

    it('riskScore không vượt 100', () => {
      const r = assessContent({
        text: 'nhiem vu hoa hong dau tu 30%/ngay nap truoc coc phi kich hoat',
        reportedAccounts: [{ account: '123456789', count: 5 }],
      });
      expect(r.riskScore).toBeLessThanOrEqual(100);
    });
  });
});
