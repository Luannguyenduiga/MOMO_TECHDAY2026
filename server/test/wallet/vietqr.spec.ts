import { buildVietQr, crc16 } from '../../src/wallet/vietqr';

describe('VietQR', () => {
  it('CRC-16/CCITT-FALSE đúng vector chuẩn', () => {
    expect(crc16('123456789')).toBe('29B1');
  });

  it('chuỗi có đủ trường NAPAS và CRC khớp phần thân', () => {
    const qr = buildVietQr({
      bin: '970422',
      account: '0123456789',
      amount: 500000,
      content: 'KD8F3A2QX7',
    });
    expect(qr.startsWith('000201010212')).toBe(true); // phiên bản 01, QR động
    expect(qr).toContain('0010A000000727'); // NAPAS
    expect(qr).toContain('0006970422011001234567890208QRIBFTTA');
    expect(qr).toContain('5303704'); // VND
    expect(qr).toContain('5406500000');
    expect(qr).toContain('5802VN');
    expect(qr).toContain('62140810KD8F3A2QX7');
    const body = qr.slice(0, -4);
    expect(body.endsWith('6304')).toBe(true);
    expect(qr.slice(-4)).toBe(crc16(body));
  });
});
