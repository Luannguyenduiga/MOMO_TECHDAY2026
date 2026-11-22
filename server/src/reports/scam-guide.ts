/** Hướng dẫn xử lý theo loại lừa, kèm nguồn. Nội dung soạn sẵn, không gọi AI. */
export const SCAM_GUIDES = [
  {
    type: 'general',
    title: 'Khi nghi mình vừa bị lừa chuyển tiền',
    steps: [
      'Dừng chuyển thêm bất kỳ khoản nào, kể cả khi được hứa trả lại tiền.',
      'Gọi ngay tổng đài ngân hàng của bạn (số in ở mặt sau thẻ) để báo giao dịch và đề nghị phong toả, tra soát.',
      'Lưu lại bằng chứng: ảnh chụp tin nhắn, số tài khoản nhận, mã giao dịch, đường link.',
      'Đến công an phường, xã nơi gần nhất để trình báo, mang theo bằng chứng.',
      'Báo cáo tài khoản nhận trong ứng dụng để cảnh báo người khác.',
    ],
    warnings: ["Không trả phí cho bất kỳ ai hứa 'lấy lại tiền bị lừa'."],
    source:
      'Tổng hợp từ khuyến cáo của Bộ Công an và Ngân hàng Nhà nước Việt Nam',
  },
  {
    type: 'task',
    title: 'Lừa làm nhiệm vụ nhận hoa hồng',
    steps: [
      "Ngừng nạp tiền ngay: số dư 'hoa hồng' trên ứng dụng của họ là ảo, nạp thêm không giúp rút được.",
      "Không làm theo yêu cầu 'nạp để mở khoá', 'sửa lỗi thao tác', 'nâng cấp VIP'.",
      'Gọi ngân hàng để báo các giao dịch đã chuyển.',
      'Lưu lại toàn bộ nhóm chat, tên tài khoản Telegram/Zalo, số tài khoản nhận rồi trình báo công an.',
    ],
    warnings: ['Kẻ gian thường trả vài khoản nhỏ lúc đầu để tạo lòng tin.'],
    source: 'Bộ Công an',
  },
  {
    type: 'investment',
    title: 'Mời đầu tư lợi nhuận cao',
    steps: [
      "Không nạp thêm tiền và không đóng 'phí rút tiền', 'thuế'.",
      'Kiểm tra tổ chức đó có giấy phép của cơ quan quản lý hay không.',
      'Báo ngân hàng và trình báo công an kèm bằng chứng.',
    ],
    warnings: [
      'Không có khoản đầu tư hợp pháp nào cam kết lãi vài phần trăm mỗi ngày và không lỗ.',
    ],
    source: 'Bộ Công an',
  },
  {
    type: 'fake_shop',
    title: 'Shop online giả, đòi chuyển khoản trước',
    steps: [
      'Liên hệ ngân hàng để báo giao dịch và đề nghị tra soát.',
      'Báo cáo trang bán hàng hoặc fanpage với nền tảng.',
      'Lần sau ưu tiên mua trong sàn chính thức và thanh toán qua sàn.',
    ],
    warnings: ['Kiểm tra kỹ từng ký tự của tên miền trước khi thanh toán.'],
    source: 'Cục An toàn thông tin',
  },
  {
    type: 'fake_loan',
    title: 'App vay tiền giả, đòi phí trước khi giải ngân',
    steps: [
      'Không đóng thêm bất kỳ phí nào.',
      'Gỡ ứng dụng, thu hồi quyền truy cập danh bạ, ảnh.',
      'Đổi mật khẩu các tài khoản đã khai báo và báo ngân hàng.',
    ],
    warnings: [
      'Tổ chức tín dụng hợp pháp không thu phí trước khi giải ngân qua tài khoản cá nhân.',
    ],
    source: 'Ngân hàng Nhà nước Việt Nam',
  },
  {
    type: 'impersonation',
    title: 'Giả danh công an, ngân hàng, cơ quan nhà nước',
    steps: [
      'Cúp máy. Cơ quan chức năng không làm việc qua điện thoại và không yêu cầu chuyển tiền.',
      'Không cài ứng dụng theo hướng dẫn qua điện thoại hay đường link.',
      'Nếu đã cài ứng dụng lạ: ngắt mạng, gọi ngân hàng khoá tài khoản.',
    ],
    warnings: [
      "Không có 'tài khoản tạm giữ' nào để bạn chứng minh trong sạch.",
    ],
    source: 'Bộ Công an',
  },
  {
    type: 'phishing',
    title: 'Lộ mật khẩu, OTP qua link giả',
    steps: [
      'Gọi ngay ngân hàng để khoá tài khoản hoặc thẻ.',
      'Đổi mật khẩu ngân hàng, email, mạng xã hội.',
      'Bật xác thực hai lớp và kiểm tra lại các thiết bị đang đăng nhập.',
    ],
    warnings: ['Không bao giờ chia sẻ mã OTP với bất kỳ ai.'],
    source: 'Ngân hàng Nhà nước Việt Nam',
  },
  {
    type: 'recovery',
    title: "Có người hứa 'lấy lại tiền bị lừa'",
    steps: [
      'Không trả phí dịch vụ, phí hồ sơ.',
      'Chỉ làm việc trực tiếp với cơ quan công an.',
      'Cảnh giác với người chủ động liên hệ sau khi bạn đăng bài kể bị lừa.',
    ],
    warnings: ['Đây thường là lần lừa thứ hai nhắm vào người vừa bị lừa.'],
    source: 'Bộ Công an',
  },
] as const;
