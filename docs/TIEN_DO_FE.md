# Tiến độ Frontend so với báo cáo và đặc tả

Cập nhật: 28/11/2026. Đối chiếu với `Khoan_Da_Bao_Cao_v2.docx` (F1–F10, luồng A–D, mức ưu tiên) và `server/docs_server/API.md`.

> Ước lượng theo tính năng, đọc code, chưa chạy kiểm thử trên trình duyệt. Không có công thức chính thức, chỉ dùng để theo dõi.

## Tổng quan

- **Ước tính tổng:** khoảng 75–80%.
- **Trạng thái mã:** `client/` chưa được commit (còn là file chưa theo dõi trong git). Cần commit và đẩy nhánh lên remote để nhóm cùng thấy.

## Theo tính năng

| Mã | Tính năng | Ước lượng | Đã có | Còn thiếu |
|---|---|---|---|---|
| F1 | Sổ chi tiêu | ~75% | Danh sách giao dịch thật, sửa nhóm chi tiêu, tải ảnh/sao kê sang F11 | Hiển thị rõ phần AI tự phân loại |
| F2 | Tổng kết | ~90% | Tab tuần (biểu đồ cột và bảng theo ngày, tính ở client), tab tháng (từ AI/backend) | — |
| F3 | Ngân sách & mục tiêu | ~40% | Đặt và đọc ngân sách tổng tháng, chi theo nhóm | Ngân sách theo nhóm, mục tiêu tiết kiệm, gói định kỳ và nhắc hoá đơn |
| F4 | Hỏi trợ lý | ~90% | Gọi `/assistant/chat` | — |
| F5 | Kiểm trước khi chuyển | ~85% | Kiểm rủi ro, popup cảnh báo, Vẫn chuyển, Gửi nhờ két, điền sẵn từ QR | Thanh toán qua link |
| F6 | Phát hiện bất thường | ~60% | Hiện kết quả kiểm gần nhất của phiên, có dữ liệu mẫu khi chưa kiểm | Đọc lịch sử kiểm từ backend |
| F7 | Kiểm nhanh | ~90% | Dán link, OCR bằng Tesseract.js, tải ảnh lời mời | — |
| F8 | Hỗ trợ khi bị lừa | ~80% | Hướng dẫn `/help/scam-guide`, báo cáo `/reports` | Kiểm thử riêng |
| F9 | Dùng thử | ~85% | Tạo tài khoản mẫu, 3 kịch bản điền sẵn F5 | Nút "Đặt lại dữ liệu mẫu" |
| F10 | Két an toàn | ~85% | Gửi, lấy về ví, chuyển cho người nhận sau `holdUntil`, Face ID và PIN | AI theo dõi lại trong lúc chờ |

## Luồng theo báo cáo

- **Luồng A (quản lý tiền hằng ngày):** phần lớn đã có. Còn thiếu: nhắc cuối tuần khi sắp vượt ngân sách.
- **Luồng B (chuyển tiền bất thường):** đã có kiểm, cảnh báo, Vẫn chuyển, Gửi két. Chưa có nhắc lại sau 15–30 phút trong FE.
- **Luồng C (kiểm nhanh):** đã có link và ảnh (OCR).
- **Luồng D (két):** đã có, trừ phần AI theo dõi trong lúc chờ.

## Mức ưu tiên trong báo cáo

- **Bắt buộc:**
  - Ví giả lập: số dư, chuyển tiền, quét QR, lịch sử — đã có.
  - F5, F6 — F5 đã có, F6 còn một phần.
  - F10 — đã có.
  - F9 — đã có, còn thiếu đặt lại dữ liệu.
  - OCR Tesseract.js — đã có.
- **Nên có:** RAG kho thủ đoạn — phía backend.
- **Bản đơn giản:** F1, F2, F4, F8 — đã có.

## Việc còn lại (theo thứ tự ưu tiên đề xuất)

1. Commit và đẩy nhánh FE lên remote.
2. F6: đọc lịch sử kiểm rủi ro từ backend thay vì chỉ phiên hiện tại.
3. F3: ngân sách theo nhóm và mục tiêu tiết kiệm (cần thêm API).
4. F9: nút "Đặt lại dữ liệu mẫu".
5. F10: AI theo dõi lại khoản trong két (phía backend).
6. Nhắc cuối tuần khi sắp vượt ngân sách (luồng A).
7. Kiểm thử trên trình duyệt cho toàn bộ FE.
