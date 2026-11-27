import {
  LinkInspector,
  type LinkInspection,
} from '../../src/link-check/link-inspector';
import { createTestApp, type TestCtx } from '../helpers/test-app';

/** Kết quả lần theo link giả, mặc định: trang bình thường, không chuyển hướng. */
function page(p: Partial<LinkInspection> = {}): LinkInspection {
  const url = p.url ?? 'https://example.com/';
  return {
    url,
    finalUrl: url,
    hops: [{ url, status: 200, via: 'http' }],
    hosts: [new URL(url).hostname],
    ips: ['93.184.216.34'],
    reachable: true,
    status: 200,
    contentType: 'text/html',
    isApk: false,
    title: 'Example Domain',
    text: 'This domain is for use in illustrative examples.',
    asksPassword: false,
    asksOtpOrCard: false,
    ...p,
  };
}

type LinkResult = {
  url: string;
  finalUrl: string;
  host: string;
  hops: unknown[];
  reachable: boolean;
  error?: string;
  isApk: boolean;
  summary: string | null;
  level: string;
  reasons: { code: string }[];
  explanation: string;
  aiUsed: boolean;
};

describe('Link check (e2e)', () => {
  let ctx: TestCtx;
  let token: string;
  let next: LinkInspection;
  const inspected: string[] = [];

  beforeAll(async () => {
    ctx = await createTestApp((b) =>
      b.overrideProvider(LinkInspector).useValue({
        inspect: (url: string) => {
          inspected.push(url);
          return Promise.resolve(next);
        },
      }),
    );
    ({ token } = await ctx.demo());
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  beforeEach(() => {
    ctx.ai.reset();
    inspected.length = 0;
    next = page();
  });

  const post = (body: object) =>
    ctx.http().post('/api/link-check').set(ctx.auth(token)).send(body);

  it('thiếu token → 401', () =>
    ctx
      .http()
      .post('/api/link-check')
      .send({ url: 'https://a.example' })
      .expect(401));

  it('thiếu url → 400', () => post({}).expect(400));

  it('url không hợp lệ → 400, không mở link', async () => {
    await post({ url: 'http://' }).expect(400);
    expect(inspected).toHaveLength(0);
  });

  it('trang bình thường → low, không gọi AI giải thích', async () => {
    const res = await post({ url: 'https://example.com/' }).expect(200);
    const b = res.body as LinkResult;
    expect(b.level).toBe('low');
    expect(b.reasons).toEqual([]);
    expect(b.finalUrl).toBe('https://example.com/');
    expect(b.host).toBe('example.com');
    expect(ctx.ai.calls.some((c) => c.method === 'explainRisk')).toBe(false);
  });

  it('link rút gọn → trang mạo danh ngân hàng đòi OTP: high, AI mô tả trang', async () => {
    next = page({
      url: 'https://bit.ly/qua-tri-an',
      finalUrl: 'https://vcb-xacthuc.top/login',
      hops: [
        { url: 'https://bit.ly/qua-tri-an', status: 301, via: 'http' },
        { url: 'https://vcb-xacthuc.top/login', status: 200, via: 'http' },
      ],
      hosts: ['bit.ly', 'vcb-xacthuc.top'],
      title: 'Đăng nhập Vietcombank',
      text: 'Nhập tài khoản, mật khẩu và mã OTP để nhận quà tri ân',
      asksPassword: true,
      asksOtpOrCard: true,
    });
    ctx.ai.extract = () =>
      Promise.resolve({
        kind: 'payment_page',
        merchantName: 'Vietcombank',
        domain: 'vcb-xacthuc.top',
        redFlags: ['Đòi nhập OTP'],
        summary:
          'Trang đăng nhập tự nhận là Vietcombank, yêu cầu nhập mật khẩu và OTP.',
      });
    ctx.ai.explainRisk = () =>
      Promise.resolve({
        explanation: 'Link này dẫn tới trang giả mạo ngân hàng.',
      });

    const res = await post({ url: 'https://bit.ly/qua-tri-an' }).expect(200);
    const b = res.body as LinkResult;
    const codes = b.reasons.map((r) => r.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'BRAND_IMPERSONATION',
        'LINK_ASKS_SECRET',
        'LINK_REDIRECT_OTHER_DOMAIN',
        'LINK_SHORTENER',
      ]),
    );
    expect(b.level).toBe('high');
    expect(b.finalUrl).toBe('https://vcb-xacthuc.top/login');
    expect(b.hops).toHaveLength(2);
    expect(b.summary).toBe(
      'Trang đăng nhập tự nhận là Vietcombank, yêu cầu nhập mật khẩu và OTP.',
    );
    expect(b.explanation).toBe('Link này dẫn tới trang giả mạo ngân hàng.');
    expect(b.aiUsed).toBe(true);

    // AI đọc trang cuối kèm đường đi của link
    const sent = ctx.ai.calls.find((c) => c.method === 'extract')!.args[0] as {
      kind: string;
      url: string;
      text: string;
    };
    expect(sent.kind).toBe('payment_page');
    expect(sent.url).toBe('https://vcb-xacthuc.top/login');
    expect(sent.text).toContain(
      'bit.ly/qua-tri-an → https://vcb-xacthuc.top/login',
    );
  });

  it('APK → không gửi AI đọc trang (không có chữ), vẫn cảnh báo bằng luật', async () => {
    next = page({
      url: 'https://dl.example/VNeID.apk',
      isApk: true,
      title: null,
      text: null,
    });
    const res = await post({ url: 'https://dl.example/VNeID.apk' }).expect(200);
    const b = res.body as LinkResult;
    expect(b.isApk).toBe(true);
    expect(b.reasons.map((r) => r.code)).toContain('LINK_APK');
    expect(b.level).toBe('medium');
    expect(ctx.ai.calls.some((c) => c.method === 'extract')).toBe(false);
  });

  it('AI lỗi → vẫn trả kết quả bằng luật, aiUsed=false', async () => {
    next = page({
      url: 'https://shopee-sale.example/flash',
      hosts: ['shopee-sale.example'],
      title: 'Shopee Sale 99%',
    });
    const res = await post({ url: 'https://shopee-sale.example/flash' }).expect(
      200,
    );
    const b = res.body as LinkResult;
    expect(b.reasons.map((r) => r.code)).toContain('SUSPICIOUS_LINK');
    expect(b.aiUsed).toBe(false);
    expect(b.explanation.length).toBeGreaterThan(0);
    expect(b.summary).toBeNull();
  });

  it('không mở được link → báo rõ, không gọi AI', async () => {
    next = page({
      reachable: false,
      error: 'timeout',
      title: null,
      text: null,
      hops: [],
    });
    const res = await post({ url: 'https://down.example/' }).expect(200);
    const b = res.body as LinkResult;
    expect(b.reachable).toBe(false);
    expect(b.error).toBe('timeout');
    expect(b.explanation).toContain('Không mở được');
    expect(ctx.ai.calls).toHaveLength(0);
  });
});
