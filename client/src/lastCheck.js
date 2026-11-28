// Kết quả kiểm chuyển tiền gần nhất (F5 ghi, F6 đọc). Chỉ lưu trong phiên trình duyệt.
const KEY = 'khoanda.lastCheck';

export function saveLastCheck(value) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Không lưu được thì bỏ qua, F6 sẽ báo chưa có dữ liệu
  }
}

export function readLastCheck() {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}
