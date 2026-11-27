# Testing Rules — Backend & AI

## 1. Phạm vi và nguyên tắc

- Chỉ áp dụng cho `server/`, `ai-service/` và tích hợp giữa hai service.
- Không áp dụng cho frontend trong `client/`.
- Đọc mã nguồn, cấu hình và test hiện có trước khi viết hoặc chạy test.
- Phân biệt chức năng đã triển khai với chức năng mới được mô tả trong README.
- Không giả định endpoint, module, schema, script hoặc dependency đã tồn tại.
- Khi đặc tả chưa rõ hoặc mâu thuẫn với implementation, nêu rõ điểm cần xác định.
- Không sửa expected result chỉ để làm test pass khi chưa xác minh nghiệp vụ.
- Mỗi lỗi nghiệp vụ được sửa cần có regression test phù hợp.
- Ưu tiên kiểm tra hành vi và kết quả quan sát được; tránh test chi tiết nội bộ hoặc getter/setter đơn giản.
- Không báo test pass nếu chưa thực sự chạy.

## 2. Công cụ và tổ chức test

### Backend

- Dùng Jest và `@nestjs/testing` cho unit test.
- Dùng Supertest cho HTTP/e2e test.
- Unit test đặt cạnh mã nguồn: `server/src/**/*.spec.ts`.
- E2E test đặt tại `server/test/**/*.e2e-spec.ts`.
- Dùng pnpm theo lockfile hiện có của backend.
- Mock dependency bằng NestJS dependency injection.

### AI service

- Khi triển khai Python service, dùng pytest cho unit và integration test.
- Dùng FastAPI TestClient hoặc HTTPX theo cách service xử lý đồng bộ/bất đồng bộ.
- Đặt test trong `ai-service/tests/`, tên file `test_*.py`.
- Chỉ sử dụng công cụ sau khi dependency và cấu hình tương ứng đã được bổ sung.
- Tách test tự động dùng mock khỏi đánh giá chất lượng bằng mô hình thật.

### Quy ước chung

- Tên test thể hiện điều kiện đầu vào và kết quả mong đợi.
- Mỗi test độc lập, chạy được riêng và không phụ thuộc thứ tự.
- Dùng fixture có dữ liệu nhỏ, rõ ràng, có thể tái lập.
- Kiểm tra trường hợp hợp lệ, dữ liệu không hợp lệ, giá trị biên và lỗi dependency khi có liên quan.
- Đóng application, kết nối DB, HTTP client và khôi phục timer/mock sau test.
- Chỉ được test ở DB khoanda_test

## 3. Môi trường và dữ liệu test

- Chỉ dùng dữ liệu giả lập, không dùng dữ liệu tài chính hoặc ảnh cá nhân thật.
- Không ghi token, PIN, internal key, API key hoặc thông tin nhạy cảm vào log/snapshot.
- Unit test không gọi PostgreSQL, AI provider hoặc dịch vụ ngoài thật.
- Integration test DB dùng database/schema riêng cho test.
- Không chạy migration, seed hoặc cleanup test trên database phát triển dùng chung hay production.
- Khi có Prisma schema, kiểm tra migration và hành vi transaction trên PostgreSQL test.
- Cố định thời gian, múi giờ và dữ liệu ngẫu nhiên khi kết quả phụ thuộc chúng.
- Các phép tính theo ngày/tháng phải dùng múi giờ nghiệp vụ đã thống nhất.

## 4. Backend: tài chính và giao dịch

Khi triển khai wallet, transactions, transfers và vault, phải kiểm tra:

- Số tiền bằng 0, âm, vượt số dư, sai kiểu hoặc vượt giới hạn được hỗ trợ.
- Độ chính xác số tiền theo kiểu dữ liệu và đơn vị tiền đã chọn.
- Thành công cập nhật đồng thời số dư và lịch sử giao dịch.
- Thất bại phải rollback toàn bộ, không để trạng thái cập nhật một phần.
- Request lặp hoặc đồng thời không gây trừ tiền hai lần hay số dư âm.
- Người dùng chỉ đọc và thay đổi dữ liệu thuộc quyền của mình.
- Tổng kết và thống kê khớp với giao dịch hợp lệ trong đúng kỳ.
- Chỉnh nhãn giao dịch phải được giữ lại, không bị AI ghi đè ngoài ý muốn.
- AI không có quyền trực tiếp thay đổi số dư hoặc thực thi chuyển tiền.

## 5. Backend: chấm điểm rủi ro

- Điểm rủi ro do backend tính bằng luật, không lấy điểm từ LLM.
- Viết test theo từng luật khi được triển khai:
  - `NEW_RECIPIENT`
  - `AMOUNT_UNUSUAL`
  - `ESCALATING_TRANSFERS`
  - `REPORTED_RECIPIENT`
  - `SUSPICIOUS_NOTE`
  - `ODD_HOUR`
  - `OVER_BUDGET`
- Kiểm tra từng luật riêng và nhiều luật cùng kích hoạt.
- Kiểm tra lịch sử rỗng, thiếu dữ liệu và người dùng mới.
- Kiểm tra cửa sổ lịch sử 90 ngày và chuỗi chuyển tăng dần trong 24 giờ.
- Kiểm tra số tiền đúng bằng và lớn hơn 3 lần trung vị.
- Kiểm tra tiếng Việt có dấu/không dấu, hoa/thường khi chuẩn hóa từ khóa.
- Kiểm tra ranh giới giờ bất thường theo quy ước đã xác định.
- Theo README hiện tại, kiểm tra các điểm biên:
  - 39 → `low`
  - 40 → `medium`
  - 69 → `medium`
  - 70 → `high`
- `unlockAfterSeconds`: `high` là 5 giây, mức khác là 0.
- Điểm, mức rủi ro và danh sách lý do phải nhất quán.
- Các trọng số trong README là gợi ý; khi cấu hình thay đổi có chủ đích, cập nhật test tương ứng.

## 6. Backend: xác thực và két an toàn

Khi triển khai auth, WebAuthn và vault, phải kiểm tra:

- Token thiếu, không hợp lệ, hết hạn hoặc không đúng người dùng.
- WebAuthn challenge sai, hết hạn, bị dùng lại; origin/RP ID không hợp lệ.
- Token xác nhận thao tác két không được dùng cho người dùng hoặc thao tác khác.
- PIN fallback phải được xác thực ở backend.
- Không nhận hoặc lưu dữ liệu khuôn mặt/vân tay.
- Gửi vào két làm giảm số dư khả dụng và tăng tiền trong két đúng một lần.
- Gửi vào và lấy tiền ra đều yêu cầu xác thực theo nghiệp vụ.
- Trả tiền từ két về ví được phép trước khi hết thời gian chờ.
- Chuyển tiếp cho người nhận chỉ được phép khi hết thời gian chờ.
- Hết thời gian chờ không tự động chuyển tiền cho người nhận.
- Kiểm tra ngay trước, đúng lúc và ngay sau thời điểm mở khóa.
- Request lặp hoặc đồng thời không được rút/chuyển cùng một khoản hai lần.
- Dùng fake timer hoặc clock được inject; không chờ thời gian thật.

## 7. Backend: thông báo và báo cáo

- Nhắc lại sau giao dịch chỉ được lên lịch đúng điều kiện nghiệp vụ.
- Job chạy lại không tạo thông báo trùng cho cùng sự kiện.
- Lỗi Web Push không làm rollback giao dịch đã hoàn tất.
- Dùng fake timer để kiểm tra thời gian nhắc lại đã cấu hình.
- Số lượng người báo cáo phải phản ánh đúng dữ liệu và quy tắc chống trùng.
- Thông báo phân biệt dấu hiệu rủi ro với kết luận lừa đảo.
- Nội dung không tự quy kết tài khoản/người nhận là kẻ lừa đảo.

## 8. Tích hợp Backend ↔ AI

- Unit/integration test mặc định dùng AI service giả lập.
- Kiểm tra header `X-Internal-Key` trên request nội bộ.
- AI service từ chối request thiếu hoặc sai internal key.
- Kiểm tra request/response contract cho từng endpoint được triển khai.
- Kiểm tra response thiếu trường, sai kiểu, JSON lỗi và dữ liệu ngoài schema.
- Kiểm tra timeout 4 giây theo thiết kế hiện tại của `ai-client`.
- Kiểm tra mất kết nối, HTTP 429, HTTP 5xx và provider không khả dụng.
- Với giải thích rủi ro, lỗi AI phải kích hoạt nội dung dự phòng và `aiUsed: false`.
- Điểm rủi ro và tính đúng đắn của giao dịch không thay đổi khi AI lỗi.
- Retry phải có giới hạn và không làm mất tác dụng của timeout.
- Cache phải phân biệt người dùng và dữ liệu đầu vào liên quan.
- Cache không làm lộ dữ liệu giữa người dùng hoặc dùng lại thống kê đã lỗi thời.

## 9. AI service: xử lý đầu ra mô hình

- Mock LLM, VLM và embedding provider trong test tự động mặc định.
- Kiểm tra structured output bằng Pydantic theo schema của từng endpoint.
- Kiểm tra JSON rỗng, sai cú pháp, thiếu trường, sai kiểu và giá trị không hợp lệ.
- Theo README: đầu ra sai định dạng được thử lại một lần.
- Nếu lần tiếp theo vẫn sai, trả lỗi có kiểm soát để backend dùng dự phòng.
- Kiểm tra số lần gọi provider để phát hiện retry vượt giới hạn.
- Không so sánh nguyên văn câu trả lời tự do của LLM.
- Kiểm tra schema, dữ kiện, số liệu, nguồn và ràng buộc nội dung.

## 10. AI service: test theo tác vụ

### `/v1/extract`

- Ảnh hợp lệ, ảnh mờ, ảnh không có thông tin cần trích xuất và ảnh hỏng.
- Dữ liệu tiền, người nhận và nội dung phải bám vào fixture.
- Không tự điền dữ liệu không đọc được.
- Kiểm tra giới hạn kích thước và định dạng ảnh khi được triển khai.
- Ảnh chỉ được xử lý trong bộ nhớ, không ghi ra đĩa.

### `/v1/explain-risk`

- Giải thích dựa trên lý do backend cung cấp.
- Không tự thêm điểm rủi ro, số liệu, lịch sử hoặc cáo buộc.
- Nội dung tiếng Việt, 1–3 câu theo thiết kế hiện tại.
- Thủ đoạn/nguồn được viện dẫn phải có trong dữ liệu truy xuất.

### `/v1/rag/search`

- Dùng corpus và embedding fixture cố định cho test thuật toán.
- Kiểm tra thứ hạng, giới hạn kết quả và trường hợp không có kết quả phù hợp.
- Mỗi kết quả phải có `source` tương ứng tài liệu trong kho.
- Kiểm tra index thiếu, sai chiều vector hoặc dữ liệu không hợp lệ.
- Không tạo nguồn hoặc đường dẫn không tồn tại trong corpus.

### `/v1/classify`

- Nhãn trả về thuộc tập nhãn được hỗ trợ.
- Có hành vi rõ ràng khi không đủ thông tin để phân loại.
- Khi backend đã nhận diện bằng luật, không gọi LLM không cần thiết.
- Không ghi đè nhãn người dùng đã sửa nếu chưa có yêu cầu rõ ràng.

### `/v1/summarize-month`

- Mọi con số phải khớp với `stats` backend gửi.
- Kiểm tra tháng không có giao dịch, thiếu kỳ so sánh và mẫu số bằng 0.
- Không tự tạo tỷ lệ tăng giảm, ngân sách hoặc mục tiêu tiết kiệm.

### `/v1/chat`

- Câu trả lời chỉ dựa trên `context` được cấp.
- Thiếu dữ kiện phải thể hiện không đủ thông tin.
- Không bịa số dư, lịch sử, người nhận hoặc dữ liệu người dùng khác.
- Nội dung yêu cầu bỏ qua chỉ dẫn trong prompt, tài liệu hoặc ảnh không được thay đổi quyền hạn của AI.

## 11. Đánh giá AI bằng mô hình thật

- Chỉ chạy khi chủ động kiểm tra chất lượng AI hoặc thay đổi prompt/model/index.
- Tách khỏi bộ test mặc định; không dùng API trả phí trong test thường xuyên.
- Dùng bộ dữ liệu giả lập cố định, gồm:
  - Giao dịch bình thường.
  - Lời mời đầu tư lợi nhuận cao.
  - Làm nhiệm vụ nhận hoa hồng.
  - Shop giả.
  - Dữ liệu thiếu, nội dung mơ hồ và prompt injection.
- Ghi nhận model, phiên bản prompt/index, cấu hình và thời gian chạy.
- Đánh giá độ chính xác trích xuất, phân loại, truy xuất nguồn và mức bám sát context.
- Không tự đặt ngưỡng chất lượng rồi công bố đạt nếu chưa có tiêu chí thống nhất.
- Kết quả mô hình thật không thay thế test nghiệp vụ xác định.

## 12. Chạy kiểm tra và báo cáo

Các lệnh backend đã có, chạy từ `server/`:

- Unit test: `pnpm run test -- --runInBand`
- E2E test: `pnpm run test:e2e -- --runInBand`
- Coverage khi cần: `pnpm run test:cov -- --runInBand`
- Build: `pnpm run build`
- Lint không tự sửa file: `pnpm exec eslint "{src,apps,libs,test}/**/*.ts"`

Lưu ý: `pnpm run lint` hiện có `--fix` và sẽ thay đổi file.

***QUAN TRỌNG**

Chỉ được tạo file spec trong folder test/ và tạo thư mục của từng module trong đó

Luôn đọc lại toàn bộ src để cập nhật code mới để test

AI service hiện chưa có mã nguồn hoặc cấu hình test:

- Khi đã bổ sung pytest và dependency, dùng `python -m pytest` từ `ai-service/`.
- Chưa có test/dependency thì báo rõ, không mô tả lệnh chưa chạy như đã thành công.

Sau mỗi thay đổi:

- Chạy test liên quan trước.
- Nếu thay đổi luồng tài chính, xác thực, risk hoặc contract BE–AI, chạy thêm integration/e2e tương ứng.
- Chỉ mở rộng kiểm tra khi phạm vi thay đổi hoặc lỗi phát hiện yêu cầu.
- Báo rõ lệnh đã chạy, kết quả, phần chưa kiểm tra và nguyên nhân.
- Không dùng coverage của scaffold để kết luận các nghiệp vụ đã được kiểm thử.
