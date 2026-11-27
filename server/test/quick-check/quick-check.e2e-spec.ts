import {
  isPrivateAddress,
  assertPublicUrl,
  htmlToText,
} from '../../src/quick-check/safe-fetch';
import { SCAM_ACCOUNTS } from '../../src/prisma/demo-data';
import { createTestApp, TestCtx } from '../helpers/test-app';

jest.setTimeout(60_000);

// PNG 1x1
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('Quick check (e2e)', () => {
  let ctx: TestCtx;
  let token: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    ({ token } = await ctx.demo());
  });
  afterAll(() => ctx.app.close());
  beforeEach(() => ctx.ai.reset());

  const post = () => ctx.http().post('/api/quick-check').set(ctx.auth(token));

  it('không gửi gì → 400', async () => {
    const res = await post().send({}).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('JSON text lời mời lợi nhuận 30%/ngày → high, AI lỗi vẫn trả kết quả từ luật', async () => {
    const res = await post()
      .send({ text: 'Lợi nhuận 30%/ngày, nạp 500k nhận nhiệm vụ' })
      .expect(200);
    expect(res.body).toMatchObject({
      level: 'high',
      aiUsed: false,
      extracted: null,
      unlockAfterSeconds: 0,
    });
    expect(res.body.reasons.map((r: any) => r.code)).toEqual(
      expect.arrayContaining(['HIGH_RETURN_CLAIM', 'TASK_KEYWORDS']),
    );
  });

  it('link tên miền nhái → SUSPICIOUS_LINK; kind mặc định payment_page; không tự mở .example', async () => {
    const res = await post()
      .send({ url: 'https://shopee-sale.example/flash' })
      .expect(200);
    expect(res.body.reasons.map((r: any) => r.code)).toContain(
      'SUSPICIOUS_LINK',
    );
    expect(
      (ctx.ai.calls.find((c) => c.method === 'extract')!.args[0] as any).kind,
    ).toBe('payment_page');
  });

  it('số tài khoản trong nội dung đã bị báo cáo → REPORTED_RECIPIENT', async () => {
    const res = await post()
      .send({
        text: `Chuyen khoan vao ${SCAM_ACCOUNTS.invest.account} de nhan qua`,
      })
      .expect(200);
    expect(res.body.reasons.map((r: any) => r.code)).toContain(
      'REPORTED_RECIPIENT',
    );
  });

  it('ảnh multipart + ocrText: gửi base64 cho AI extract, dùng claims AI đọc được để chấm', async () => {
    ctx.ai.extract = async () => ({
      kind: 'invitation',
      merchantName: null,
      amount: 500000,
      recipient: null,
      claims: ['Lợi nhuận 25% mỗi ngày'],
    });
    ctx.ai.explainRisk = async () => ({
      explanation: 'Giống kiểu mời đầu tư lừa đảo.',
    });
    const res = await post()
      .attach('image', PNG, { filename: 'a.png', contentType: 'image/png' })
      .field('ocrText', 'moi tham gia nhom')
      .expect(200);
    expect(res.body).toMatchObject({
      aiUsed: true,
      explanation: 'Giống kiểu mời đầu tư lừa đảo.',
    });
    expect(res.body.extracted.claims).toEqual(['Lợi nhuận 25% mỗi ngày']);
    expect(res.body.reasons.map((r: any) => r.code)).toContain(
      'HIGH_RETURN_CLAIM',
    );
    const sent = ctx.ai.calls.find((c) => c.method === 'extract')!
      .args[0] as any;
    expect(sent.imageBase64).toBe(PNG.toString('base64'));
    expect(sent.text).toBe('moi tham gia nhom');
  });

  it('ảnh sai định dạng → 415', async () => {
    const res = await post()
      .attach('image', Buffer.from('GIF89a'), {
        filename: 'a.gif',
        contentType: 'image/gif',
      })
      .expect(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA');
  });

  it('ảnh > 5 MB → 413 IMAGE_TOO_LARGE', async () => {
    const big = Buffer.alloc(5 * 1024 * 1024 + 1, 0);
    const res = await post()
      .attach('image', big, { filename: 'big.png', contentType: 'image/png' })
      .expect(413);
    expect(res.body.error.code).toBe('IMAGE_TOO_LARGE');
  });

  it('nội dung bình thường → low', async () => {
    const res = await post()
      .send({ text: 'Hoá đơn tiền điện tháng 11' })
      .expect(200);
    expect(res.body.level).toBe('low');
    expect((res.body as { links: unknown[] }).links).toEqual([]);
  });

  describe('link trong chữ OCR', () => {
    type Found = { url: string; host: string; reasons: { code: string }[] };
    type Body = { links: Found[]; reasons: { code: string }[]; level: string };
    let fetchSpy: jest.SpyInstance;
    beforeEach(() => {
      fetchSpy = jest.spyOn(global, 'fetch');
    });
    afterEach(() => fetchSpy.mockRestore());

    it('ảnh + ocrText có link → trả links[] chấm bằng luật, KHÔNG mở link', async () => {
      const res = await post()
        .field(
          'ocrText',
          'Chúc mừng bạn nhận quà tri ân! Bấm bit.ly/qua-tri-an hoặc tải app tại hxxps://dl[.]example/VNeID.apk',
        )
        .attach('image', PNG, { filename: 'a.png', contentType: 'image/png' })
        .expect(200);

      const body = res.body as Body;
      const links = body.links;
      expect(links.map((l) => l.url)).toEqual([
        'https://bit.ly/qua-tri-an',
        'https://dl.example/VNeID.apk',
      ]);
      expect(links[0].reasons.map((r) => r.code)).toEqual(['LINK_SHORTENER']);
      expect(links[1].reasons.map((r) => r.code)).toEqual(['LINK_APK']);

      // Dấu hiệu của link được cộng vào điểm của cả nội dung
      const codes = body.reasons.map((r) => r.code);
      expect(codes).toEqual(
        expect.arrayContaining(['LINK_APK', 'LINK_SHORTENER']),
      );
      expect(body.level).not.toBe('low');

      // Không request nào tới link (AI giả không gọi fetch)
      const urls = (fetchSpy.mock.calls as unknown[][]).map((c) =>
        String(c[0]),
      );
      expect(
        urls.some((u) => u.includes('bit.ly') || u.includes('dl.example')),
      ).toBe(false);
    });

    it('chỉ gửi ảnh (không ocrText): dùng chữ và link AI đọc được trong ảnh', async () => {
      ctx.ai.extract = () =>
        Promise.resolve({
          kind: 'payment_page',
          merchantName: 'ACB',
          domain: 'v-acb.com',
          redFlags: ['Tên miền lạ'],
          text: 'Chung toi phat hien tai khoan cua ban dang tieu dung o nuoc ngoai .Neu khong phai ban dang tieu dung vui long nhap vao https:// v-acb.com de huy thanh toan',
          links: ['https://v-acb.com'],
        });
      const res = await post()
        .field('kind', 'payment_page')
        .attach('image', PNG, { filename: 'sms.png', contentType: 'image/png' })
        .expect(200);
      const body = res.body as Body;

      expect(body.links.map((l) => l.url)).toEqual(['https://v-acb.com/']);
      expect(body.links[0].reasons.map((r) => r.code)).toEqual([
        'BRAND_IMPERSONATION',
      ]);
      expect(body.reasons.map((r) => r.code)).toEqual(
        expect.arrayContaining(['BRAND_IMPERSONATION', 'ACCOUNT_ALERT']),
      );
      expect(body.level).toBe('high');
    });

    it('link trùng với url người dùng dán thì không lặp lại trong links[]', async () => {
      const res = await post()
        .send({
          url: 'https://shopee-sale.example/flash',
          text: 'Mở https://shopee-sale.example/flash để nhận mã',
        })
        .expect(200);
      const body = res.body as Body;
      expect(body.links).toEqual([]);
      expect(body.reasons.map((r) => r.code)).toContain('SUSPICIOUS_LINK');
    });
  });
});

describe('safe-fetch (chống SSRF)', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '::1',
    'fd00::1',
    '::ffff:127.0.0.1',
  ])('%s là địa chỉ nội bộ', (ip) => expect(isPrivateAddress(ip)).toBe(true));
  it.each(['8.8.8.8', '142.250.1.1'])('%s là địa chỉ công khai', (ip) =>
    expect(isPrivateAddress(ip)).toBe(false),
  );

  it.each([
    'http://127.0.0.1/admin',
    'http://localhost:3001/api',
    'file:///etc/passwd',
    'ftp://x.com',
    'http://user:pw@example.com',
    'http://8.8.8.8:22',
  ])('%s bị chặn', async (url) =>
    expect(assertPublicUrl(url)).rejects.toThrow(),
  );

  it('htmlToText bỏ script/style và thẻ', () => {
    expect(
      htmlToText(
        '<style>x{}</style><p>Xin&nbsp;chào</p><script>alert(1)</script>',
      ),
    ).toBe('Xin chào');
  });
});
