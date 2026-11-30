import type { RiskLevel, RiskReason } from './ai-client.types';

/**
 * Lời giải thích soạn sẵn khi AI lỗi hoặc chậm quá 4 giây (aiUsed: false).
 * Giọng văn: xưng "bạn", chỉ nêu dấu hiệu, không quy kết người nhận là kẻ lừa đảo.
 */
const REASON_SENTENCE: Record<string, string> = {
  NEW_RECIPIENT: 'Đây là lần đầu bạn chuyển cho tài khoản này.',
  AMOUNT_UNUSUAL: 'Số tiền lớn hơn nhiều so với mức bạn thường chuyển.',
  ESCALATING_TRANSFERS:
    'Bạn đã chuyển nhiều lần cho cùng người nhận trong 24 giờ, mỗi lần nhiều hơn, giống kiểu lừa "làm nhiệm vụ".',
  REPORTED_RECIPIENT: 'Tài khoản nhận đã bị người dùng khác báo cáo.',
  SUSPICIOUS_NOTE:
    'Nội dung chuyển khoản có từ ngữ hay gặp trong các vụ lừa đảo.',
  SUSPICIOUS_LINK:
    'Đường link bạn mở có tên miền giống trang nhái của các sàn, ngân hàng.',
  ODD_HOUR: 'Giao dịch diễn ra vào giờ bạn ít khi chuyển tiền.',
  OVER_BUDGET: 'Khoản này làm bạn vượt ngân sách tháng.',
  HIGH_RETURN_CLAIM:
    'Nội dung hứa lợi nhuận cao bất thường, giống kiểu mời đầu tư lừa đảo.',
  TASK_KEYWORDS:
    'Nội dung nhắc đến nhiệm vụ, hoa hồng, giống kiểu lừa làm việc online.',
  DEPOSIT_REQUEST: 'Nội dung yêu cầu đặt cọc hoặc nạp tiền trước.',
  LINK_APK:
    'Link tải về file cài ứng dụng ngoài kho chính thức, có thể là ứng dụng giả để chiếm quyền điện thoại.',
  BRAND_IMPERSONATION:
    'Trang tự nhận là thương hiệu quen thuộc nhưng không nằm trên tên miền chính chủ.',
  LINK_ASKS_SECRET:
    'Trang đòi nhập mật khẩu, OTP hoặc số thẻ trên một tên miền lạ.',
  LINK_IP_HOST:
    'Link dùng địa chỉ IP thay cho tên miền, trang thật hiếm khi làm vậy.',
  LINK_PUNYCODE: 'Tên miền dùng ký tự đặc biệt dễ nhìn nhầm với tên miền thật.',
  LINK_REDIRECT_OTHER_DOMAIN: 'Link tự chuyển bạn sang một tên miền khác.',
  LINK_SHORTENER: 'Link rút gọn che mất địa chỉ thật của trang.',
  LINK_NO_HTTPS: 'Trang không dùng kết nối bảo mật (https).',
  ACCOUNT_ALERT:
    'Tin nhắn báo tài khoản có vấn đề rồi bảo bấm link để xử lý, trong khi ngân hàng không gửi link qua tin nhắn.',
  URGENCY_PRESSURE:
    'Tin nhắn hối thúc bạn phải xử lý gấp qua link, cách kẻ gian hay dùng để bạn không kịp suy nghĩ.',
};

const ACTION: Record<RiskLevel, string> = {
  high: 'Bạn nên dừng lại, gọi cho người thân hoặc gửi tiền vào két an toàn để có thêm thời gian kiểm tra.',
  medium: 'Bạn nên kiểm tra kỹ người nhận trước khi chuyển.',
  low: '',
};

export function fallbackExplanation(
  level: RiskLevel,
  reasons: RiskReason[],
): string {
  if (reasons.length === 0) return 'Chưa thấy dấu hiệu bất thường.';
  // Tối đa 2 lý do + 1 câu gợi ý = 3 câu
  const sentences = reasons
    .slice(0, 2)
    .map((r) => REASON_SENTENCE[r.code] ?? r.message);
  if (ACTION[level]) sentences.push(ACTION[level]);
  return sentences.join(' ');
}
