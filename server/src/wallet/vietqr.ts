/**
 * Chuỗi VietQR (chuẩn EMVCo / NAPAS 247) để app ngân hàng nào quét cũng điền sẵn
 * tài khoản nhận, số tiền và nội dung chuyển khoản.
 */

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) theo EMVCo. */
export function crc16(input: string): string {
  let crc = 0xffff;
  for (const byte of Buffer.from(input, 'utf8')) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Một trường TLV: id 2 số + độ dài 2 số + giá trị. */
function tlv(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, '0')}${value}`;
}

export type VietQrInput = {
  /** Mã BIN 6 số của ngân hàng nhận, vd. MB = 970422 */
  bin: string;
  account: string;
  amount: number;
  /** Nội dung chuyển khoản, chỉ nên dùng A-Z 0-9 */
  content: string;
};

export function buildVietQr({
  bin,
  account,
  amount,
  content,
}: VietQrInput): string {
  const beneficiary = tlv('00', bin) + tlv('01', account);
  const merchant =
    tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');
  const body =
    tlv('00', '01') +
    tlv('01', '12') + // QR động: dùng 1 lần, có số tiền
    tlv('38', merchant) +
    tlv('53', '704') + // VND
    tlv('54', String(amount)) +
    tlv('58', 'VN') +
    tlv('62', tlv('08', content)) +
    '6304';
  return body + crc16(body);
}
