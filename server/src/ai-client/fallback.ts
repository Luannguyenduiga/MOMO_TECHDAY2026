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
