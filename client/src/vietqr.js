// Đọc mã VietQR / QR chuyển khoản theo chuẩn EMVCo (dùng chung cho mọi ngân hàng).

// BIN (6 số đầu của tài khoản ngân hàng) → mã ngân hàng trong danh sách F5
export const BANK_BY_BIN = {
  '970436': 'VCB',
  '970422': 'MB',
  '970407': 'TCB',
  '970418': 'BIDV',
  '970415': 'VTB',
  '970416': 'ACB',
  '970423': 'TPB',
  '970432': 'VPB',
};

// Tách chuỗi TLV: mỗi mục là id (2 số) + độ dài (2 số) + giá trị
export function parseTlv(s) {
  const out = {};
  let i = 0;
  while (i < s.length) {
    if (i + 4 > s.length) return null;
    const id = s.slice(i, i + 2);
    const len = Number(s.slice(i + 2, i + 4));
    if (!Number.isInteger(len) || i + 4 + len > s.length) return null;
    out[id] = s.slice(i + 4, i + 4 + len);
    i += 4 + len;
  }
  return out;
}

// CRC-16/CCITT-FALSE, dùng để kiểm mục 63 ở cuối mã
function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

// Trả về { bin, account, name, amount, note } hoặc null nếu không phải mã chuyển khoản hợp lệ
export function parseVietQr(text) {
  if (typeof text !== 'string' || !text.startsWith('000201')) return null;

  const crcAt = text.lastIndexOf('6304');
  if (crcAt < 0 || text.length !== crcAt + 8) return null;
  if (crc16(text.slice(0, crcAt + 4)) !== text.slice(crcAt + 4)) return null;

  const root = parseTlv(text);
  if (!root) return null;

  const merchant = root['38'] ? parseTlv(root['38']) : null;
  const bank = merchant?.['01'] ? parseTlv(merchant['01']) : null;
  const bin = bank?.['00'];
  const account = bank?.['01'];
  if (!bin || !account) return null;

  const addl = root['62'] ? parseTlv(root['62']) : null;
  return {
    bin,
    account,
    name: root['59'] ?? '',
    amount: root['54'] ?? '',
    note: addl?.['08'] ?? '',
  };
}

// Chuyển kết quả đọc thành tham số điền sẵn cho form F5. Trả null nếu ngân hàng chưa hỗ trợ.
export function toTransferParams(qr) {
  const bank = BANK_BY_BIN[qr.bin];
  if (!bank) return null;
  const params = { account: qr.account, bank };
  if (qr.name) params.name = qr.name;
  if (qr.amount) params.amount = String(Math.round(Number(qr.amount)));
  if (qr.note) params.note = qr.note;
  return params;
}
