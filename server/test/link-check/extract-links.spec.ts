import {
  checkLinkWithoutOpening,
  extractLinks,
  MAX_LINKS,
} from '../../src/link-check/extract-links';

describe('extractLinks', () => {
  it('link đầy đủ và link thiếu https://', () => {
    expect(
      extractLinks(
        'Nhận quà tại https://shopee-sale.example/qua hoặc bit.ly/qua-tri-an nhé',
      ),
    ).toEqual(['https://shopee-sale.example/qua', 'https://bit.ly/qua-tri-an']);
  });

  it('bỏ dấu câu và ngoặc dính ở cuối', () => {
    expect(
      extractLinks('Vào link (bit.ly/abc). Hoặc https://a.example/x?y=1,'),
    ).toEqual(['https://bit.ly/abc', 'https://a.example/x?y=1']);
  });

  it('giữ ngoặc là một phần của link', () => {
    expect(extractLinks('https://vi.wikipedia.org/wiki/Lua_(dao)')).toEqual([
      'https://vi.wikipedia.org/wiki/Lua_(dao)',
    ]);
  });

  it('gỡ cách viết che link: hxxp, [.], (dot)', () => {
    expect(
      extractLinks('hxxps://vcb-xacthuc[.]top/login và momo(dot)vn'),
    ).toEqual(['https://vcb-xacthuc.top/login', 'https://momo.vn/']);
  });

  it('không nhận nhầm chữ thường là link', () => {
    expect(
      extractLinks(
        'Lãi 3.5% mỗi tháng, v.v. Gửi tp.hcm lúc 10.30, email abc@gmail.com, số 0987.654.321',
      ),
    ).toEqual([]);
  });

  it('host là IP', () => {
    expect(extractLinks('tải app tại 103.20.1.5/app.apk')).toEqual([
      'https://103.20.1.5/app.apk',
    ]);
  });

  it('bỏ trùng (khác hoa thường) và tối đa MAX_LINKS link', () => {
    const text = 'BIT.LY/A bit.ly/A a.example b.example c.example d.example';
    const links = extractLinks(text);
    expect(links).toHaveLength(MAX_LINKS);
    expect(links[0]).toBe('https://bit.ly/A');
  });
});

describe('checkLinkWithoutOpening', () => {
  const codes = (url: string) =>
    checkLinkWithoutOpening(url).reasons.map((r) => r.code);

  it('chỉ chấm bằng luật trên link', () => {
    expect(codes('https://bit.ly/x')).toEqual(['LINK_SHORTENER']);
    expect(codes('https://shopee-sale.example/qua')).toEqual([
      'SUSPICIOUS_LINK',
    ]);
    expect(codes('https://dl.example/VNeID.apk')).toEqual(['LINK_APK']);
    expect(codes('http://103.20.1.5/a')).toEqual(
      expect.arrayContaining(['LINK_IP_HOST', 'LINK_NO_HTTPS']),
    );
    expect(codes('https://shopee.vn/')).toEqual([]);
  });

  it('tên miền mang tên thương hiệu nhưng không chính chủ → BRAND_IMPERSONATION', () => {
    expect(codes('https://vneid-capnhat.top/xacthuc')).toEqual([
      'BRAND_IMPERSONATION',
    ]);
    expect(codes('https://vietcombankonline.top/')).toEqual([
      'BRAND_IMPERSONATION',
    ]);
    expect(codes('https://momo-vn.top/')).toEqual(['BRAND_IMPERSONATION']);
    // Thương hiệu + từ dụ dỗ, hoặc đã có trong danh sách nhái: chỉ tính SUSPICIOUS_LINK (nặng hơn)
    expect(codes('https://momo-hoantien.top/')).toEqual(['SUSPICIOUS_LINK']);
    expect(codes('https://momo-hoantien.example/')).toEqual([
      'SUSPICIOUS_LINK',
    ]);
  });

  it('tên ngân hàng ngắn đứng riêng trong tên miền: v-acb.com, vib-online.top', () => {
    expect(codes('https://v-acb.com')).toEqual(['BRAND_IMPERSONATION']);
    expect(codes('https://vib-online.top/')).toEqual(['BRAND_IMPERSONATION']);
    expect(codes('https://www.acb.com.vn/')).toEqual([]);
    expect(codes('https://vibe.example/')).toEqual([]);
  });

  it('không bắt nhầm tên miền chính chủ và từ chứa tên ngắn', () => {
    expect(codes('https://online.vietcombank.com.vn/')).toEqual([]);
    expect(codes('https://www.evnhcmc.vn/')).toEqual([]);
    expect(codes('https://vneid.gov.vn/')).toEqual([]);
    expect(codes('https://devnet.example/')).toEqual([]);
    expect(codes('https://tikivn.example/')).toEqual([]);
  });
});
