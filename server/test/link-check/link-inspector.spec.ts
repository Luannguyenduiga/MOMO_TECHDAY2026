import {
  inspectLink,
  MAX_HOPS,
  type InspectDeps,
} from '../../src/link-check/link-inspector';
import { linkReasons } from '../../src/risk/risk.rules';

type Page = {
  status?: number;
  headers?: Record<string, string>;
  body?: string;
};

/** Internet giả: map URL → phản hồi; mọi tên miền trỏ về IP công khai trừ khi khai báo. */
function fakeNet(
  pages: Record<string, Page>,
  ips: Record<string, string> = {},
): InspectDeps & { calls: { url: string; method: string }[] } {
  const calls: { url: string; method: string }[] = [];
  return {
    calls,
    lookup: (host) =>
      Promise.resolve([{ address: ips[host] ?? '93.184.216.34' }]),
    fetch: (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : input.toString();
      calls.push({ url, method: init?.method ?? 'GET' });
      const p = pages[url];
      if (!p) return Promise.reject(new TypeError('fetch failed'));
      return Promise.resolve(
        new Response(p.body ?? null, {
          status: p.status ?? 200,
          headers: { 'content-type': 'text/html; charset=utf-8', ...p.headers },
        }),
      );
    },
  };
}

describe('inspectLink', () => {
  it('đi theo chuyển hướng 3xx qua nhiều tên miền, ghi lại đường đi', async () => {
    const net = fakeNet({
      'https://bit.ly/qua': {
        status: 301,
        headers: { location: 'https://t.example/r?id=1' },
      },
      'https://t.example/r?id=1': {
        status: 302,
        headers: { location: '/landing' },
      },
      'https://t.example/landing': {
        status: 302,
        headers: { location: 'https://vcb-xacthuc.top/login' },
      },
      'https://vcb-xacthuc.top/login': {
        body: '<html><head><title>Đăng nhập Vietcombank</title></head><body><form><input type="text" name="user"><input type="password" name="pw"><input name="otp" placeholder="Mã OTP"></form></body></html>',
      },
    });
    const r = await inspectLink('bit.ly/qua', net);

    expect(r.url).toBe('https://bit.ly/qua');
    expect(r.finalUrl).toBe('https://vcb-xacthuc.top/login');
    expect(r.hops.map((h) => h.status)).toEqual([301, 302, 302, 200]);
    expect(r.hosts).toEqual(['bit.ly', 't.example', 'vcb-xacthuc.top']);
    expect(r.title).toBe('Đăng nhập Vietcombank');
    expect(r.asksPassword).toBe(true);
    expect(r.asksOtpOrCard).toBe(true);
    expect(r.reachable).toBe(true);
    expect(r.error).toBeUndefined();
  });

  it('chặn SSRF ở bước trung gian: tên miền trỏ về IP nội bộ thì dừng, không gọi tới', async () => {
    const net = fakeNet(
      {
        'https://ok.example/': {
          status: 302,
          headers: { location: 'http://internal.example/admin' },
        },
        'http://internal.example/admin': { body: 'secret' },
      },
      { 'internal.example': '10.0.0.5' },
    );
    const r = await inspectLink('https://ok.example/', net);
    expect(r.error).toBe('private_address');
    expect(net.calls.map((c) => c.url)).toEqual(['https://ok.example/']);
  });

  it('chặn localhost, cổng lạ và giao thức khác http/https', async () => {
    const net = fakeNet({}, { localhost: '127.0.0.1' });
    expect((await inspectLink('http://localhost/', net)).error).toBe(
      'private_address',
    );
    expect((await inspectLink('https://a.example:8080/', net)).error).toBe(
      'port',
    );
    expect((await inspectLink('ftp://a.example/', net)).error).toBe('protocol');
    expect(net.calls).toHaveLength(0);
  });

  it('nhận diện APK qua header, không đọc nội dung', async () => {
    const net = fakeNet({
      'https://dl.example/get': {
        headers: {
          'content-type': 'application/vnd.android.package-archive',
          'content-disposition': 'attachment; filename="VNeID.apk"',
        },
        body: 'PK...binary',
      },
    });
    const r = await inspectLink('https://dl.example/get', net);
    expect(r.isApk).toBe(true);
    expect(r.text).toBeNull();
  });

  it('đuôi .apk thì chỉ hỏi HEAD', async () => {
    const net = fakeNet({
      'https://dl.example/app.apk': {
        headers: { 'content-type': 'application/octet-stream' },
      },
    });
    const r = await inspectLink('https://dl.example/app.apk', net);
    expect(r.isApk).toBe(true);
    expect(net.calls[0].method).toBe('HEAD');
  });

  it('đi theo <meta refresh> và location.href trong trang', async () => {
    const net = fakeNet({
      'https://a.example/': {
        body: '<meta http-equiv="refresh" content="0;url=https://b.example/x">',
      },
      'https://b.example/x': {
        body: '<script>window.location.href = "https://c.example/final";</script>',
      },
      'https://c.example/final': { body: '<title>Trang cuối</title>xin chào' },
    });
    const r = await inspectLink('https://a.example/', net);
    expect(r.finalUrl).toBe('https://c.example/final');
    expect(r.hops.map((h) => h.via)).toEqual(['meta', 'script', 'http']);
    expect(r.title).toBe('Trang cuối');
  });

  it(`dừng sau ${MAX_HOPS} lần chuyển hướng`, async () => {
    const pages: Record<string, Page> = {};
    for (let i = 0; i < 10; i++)
      pages[`https://loop.example/${i}`] = {
        status: 302,
        headers: { location: `https://loop.example/${i + 1}` },
      };
    const r = await inspectLink('https://loop.example/0', fakeNet(pages));
    expect(r.error).toBe('too_many_redirects');
    expect(r.hops).toHaveLength(MAX_HOPS + 1);
  });

  it('không mở được (lỗi mạng) → reachable=false, có error', async () => {
    const r = await inspectLink('https://down.example/', fakeNet({}));
    expect(r.reachable).toBe(false);
    expect(r.error).toBe('fetch_failed');
  });

  it('link không hợp lệ → ném lỗi', async () => {
    await expect(inspectLink('http://', fakeNet({}))).rejects.toThrow();
  });
});

describe('linkReasons', () => {
  const base = {
    url: 'https://shopee.vn/',
    finalUrl: 'https://shopee.vn/',
    hosts: ['shopee.vn'],
    isApk: false,
    title: 'Shopee Việt Nam',
    asksPassword: true,
    asksOtpOrCard: false,
  };
  const codes = (f: Partial<typeof base>) =>
    linkReasons({ ...base, ...f }).map((r) => r.code);

  it('trang chính chủ, có ô mật khẩu → không có dấu hiệu', () => {
    expect(codes({})).toEqual([]);
  });

  it('m.shopee.vn và shopee.vn cùng tên miền gốc → không tính chuyển tên miền', () => {
    expect(
      codes({
        url: 'https://m.shopee.vn/',
        hosts: ['m.shopee.vn', 'shopee.vn'],
      }),
    ).toEqual([]);
  });

  it('link rút gọn → trang mạo danh ngân hàng đòi mật khẩu và OTP', () => {
    const c = codes({
      url: 'https://bit.ly/x',
      finalUrl: 'https://vcb-xacthuc.top/login',
      hosts: ['bit.ly', 'vcb-xacthuc.top'],
      title: 'Đăng nhập Vietcombank',
      asksOtpOrCard: true,
    });
    expect(c).toEqual(
      expect.arrayContaining([
        'BRAND_IMPERSONATION',
        'LINK_ASKS_SECRET',
        'LINK_REDIRECT_OTHER_DOMAIN',
        'LINK_SHORTENER',
      ]),
    );
  });

  it('online.vietcombank.com.vn là chính chủ (đuôi .com.vn)', () => {
    expect(
      codes({
        url: 'https://online.vietcombank.com.vn/',
        finalUrl: 'https://online.vietcombank.com.vn/',
        hosts: ['online.vietcombank.com.vn'],
        title: 'Vietcombank - Đăng nhập',
      }),
    ).toEqual([]);
  });

  it('APK, IP, punycode, http, tên miền nhái ở bước trung gian', () => {
    const c = codes({
      url: 'http://103.20.1.5/a',
      finalUrl: 'http://xn--shope-sale-7za.top/app',
      hosts: ['103.20.1.5', 'shopee-sale.example', 'xn--shope-sale-7za.top'],
      isApk: true,
      title: null as unknown as string,
      asksPassword: false,
    });
    expect(c).toEqual(
      expect.arrayContaining([
        'LINK_APK',
        'LINK_IP_HOST',
        'LINK_PUNYCODE',
        'LINK_NO_HTTPS',
        'SUSPICIOUS_LINK',
      ]),
    );
  });
});
