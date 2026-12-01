import {
  gamblingSite,
  lookalikeBrand,
} from '../../src/risk/suspicious-domains';

describe('lookalikeBrand (tên miền nhìn nhầm)', () => {
  describe('bắt được tên miền nhái', () => {
    it.each([
      ['rnicrosoft.com', 'Microsoft'], // rn → m
      ['www.rnicrosoft.com', 'Microsoft'], // bỏ www
      ['rnicrosoft-login.com', 'Microsoft'], // còn chữ thêm
      ['g00gle.com', 'Google'], // 0 → o
      ['paypa1.com', 'PayPal'], // 1 → l
      ['faceb00k.net', 'Facebook'], // 0 → o, sai TLD
      ['app1e.com', 'Apple'], // 1 → l
    ])('%s → %s', (host, brand) => {
      expect(lookalikeBrand(host)).toBe(brand);
    });
  });

  describe('KHÔNG báo nhầm', () => {
    it.each([
      'microsoft.com', // chính chủ
      'google.com', // chính chủ
      'google.com.vn', // chính chủ (đuôi 2 cấp)
      'apple.com', // chính chủ
      'paypal.com', // chính chủ
      'modern-bank.com', // có "rn" nhưng deglyph không ra brand
      'devnet.io', // chứa "evn" nhưng brand ngắn, bị bỏ qua
      'tikivn.com', // chứa "tiki" nhưng không có ký tự nhìn nhầm
      'example.com', // không liên quan
      'shopee.vn', // chính chủ
    ])('%s → null', (host) => {
      expect(lookalikeBrand(host)).toBeNull();
    });
  });
});

describe('gamblingSite (trang cờ bạc / cá độ)', () => {
  describe('bắt được', () => {
    it.each([
      'casino-online.com',
      'nohu90.club',
      'taixiu.vip',
      'sunwin.gg',
      'kubet77.net',
      '789bet.com',
      'www.rikvip.help',
      'w88.com', // token theo phần
      'go88.vin', // token theo phần
      'link-m88.net', // token theo phần
      'xoilac8k.live', // xem bóng đá lậu (biến thể có số)
      'xoilac66.tv',
      'www.cakhiatv.com',
      'socolive.sx',
      '90phut.tv',
    ])('%s → true', (host) => {
      expect(gamblingSite(host)).toBe(true);
    });
  });

  describe('KHÔNG báo nhầm', () => {
    it.each([
      'shopee.vn',
      'vietcombank.com.vn',
      'mbbank.com.vn',
      'google.com',
      'example.com',
      'planet88.com', // chứa "net88" nhưng không phải phần riêng
      'golf168.com', // chứa "f168" nhưng không phải phần riêng
      'kiwin.io', // chứa "iwin" nhưng không phải phần riêng
    ])('%s → false', (host) => {
      expect(gamblingSite(host)).toBe(false);
    });
  });
});
