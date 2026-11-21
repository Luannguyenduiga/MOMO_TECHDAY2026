# Kế hoạch Backend (NestJS) – 3 ngày

Mục tiêu: cuối ngày 3 có backend chạy trên VPS, đủ mọi endpoint trong [docs/API.md](../../docs/API.md), chạy trọn 4 luồng demo (A–D trong file ý tưởng) bằng tài khoản dùng thử. **AI service tắt thì backend vẫn chạy**, dùng lời giải thích dự phòng.

Nguyên tắc làm:

- Endpoint nào xong thì đẩy lên VPS ngay để client nối thật, không đợi cuối ngày.
- Xong ngày nào, client có ngay bộ endpoint của ngày đó (xem cột "Client dùng được" ở cuối file).
- Chưa có AI thì dùng `ai-client` trả lời dự phòng. Khi AI service xong (xem [kế hoạch AI](../../ai-service/docs_ai/KE_HOACH_AI_2_NGAY.md)) thì chỉ cần bật `AI_SERVICE_URL`.

---

## Ngày 1 – Nền móng, dữ liệu mẫu, ví và giao dịch

### Sáng: dựng dự án

- [x] `nest new server`, cài `prisma`, `@prisma/client`, `@nestjs/swagger`, `@nestjs/jwt`, `@nestjs/schedule`, `class-validator`, `bcrypt`.
- [x] `main.ts`: prefix `/api`, CORS theo `CORS_ORIGIN`, `ValidationPipe`, Swagger ở `/docs`.
- [x] Exception filter chung, trả lỗi đúng dạng `{ error: { code, message } }`.
- [x] Database local: máy đang chạy sẵn **PostgreSQL 18 ở cổng 5432**, nên dùng luôn, **không** chạy thêm `docker compose up postgres` (sẽ trùng cổng). Tạo user và database:
  ```sql
  CREATE USER khoanda WITH PASSWORD 'doi-mat-khau-nay';
  CREATE DATABASE khoanda OWNER khoanda;
  ```
- [ ] `Dockerfile` cho server (multi-stage, chạy `prisma migrate deploy` khi khởi động).

### Sáng: Prisma schema

| Bảng                  | Trường chính                                                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `User`               | id, email, passwordHash, name, pinHash?, balance, vaultBalance, monthlyBudget, isDemo, createdAt                                                                         |
| `Transaction`        | id, userId, type (`in`/`out`), amount, counterpartyName, counterpartyAccount, counterpartyBank, note, category, categorySource (`rule`/`ai`/`user`), createdAt |
| `CategoryOverride`   | userId, counterpartyAccount, category (nhớ lựa chọn khi người dùng sửa nhãn)                                                                                     |
| `TransferCheck`      | id, userId, payload (JSON), riskScore, level, reasons (JSON), explanation, scamMatch (JSON), aiUsed, expiresAt (10 phút), usedAt?                                       |
| `Transfer`           | id, userId, checkId, amount, recipient (JSON), status, createdAt                                                                                                         |
| `VaultItem`          | id, userId, amount, origin (`transfer`/`deposit`), recipient (JSON)?, holdUntil, status (`holding`/`released_wallet`/`released_recipient`), latestAlert?       |
| `WebauthnCredential` | id, userId, credentialId, publicKey, counter, transports                                                                                                                 |
| `WebauthnChallenge`  | userId, challenge, purpose, expiresAt                                                                                                                                    |
| `ActionToken`        | token (`webauthnToken`), userId, purpose, expiresAt (2 phút), usedAt?                                                                                                 |
| `Notification`       | id, userId, type, title, body, action (JSON), read, sendAt, createdAt                                                                                                    |
| `PushSubscription`   | userId, endpoint, keys (JSON)                                                                                                                                            |
| `Report`             | id, reporterId, transferId?, recipientAccount, description, createdAt                                                                                                    |

### Chiều: seed dữ liệu (F9)

- [x] `prisma/seed.ts` tạo **tài khoản mẫu** "Minh" với khoảng 3 tháng giao dịch (200–300 dòng):
  - Thu nhập: lương ngày 5 hằng tháng.
  - Chi thường xuyên: ăn uống, Grab, Shopee, điện nước, Netflix/Spotify (gói định kỳ), chuyển cho mẹ hằng tháng.
  - Chuyển cho người lạ: luôn ≤ 1,5 triệu (để luật `AMOUNT_UNUSUAL` có trung vị).
- [x] **Kịch bản lừa dựng sẵn:**
  - *Làm nhiệm vụ:* hôm nay đã chuyển 500k → 2 triệu cho `0987654321 / MB / TRAN THI B`, note "nap nhiem vu". Lần chuyển 8 triệu tiếp theo phải ra `high`.
  - *Đầu tư lợi nhuận cao:* người nhận đã có 2 báo cáo trong bảng `Report`.
  - *Shop giả:* `sourceUrl` nằm trong danh sách tên miền nhái (`shopee-sale.example`…).
- [x] Phân loại giao dịch bằng **luật và từ khoá** (`grab` → transport, `shopee` → shopping, `dien luc` → bills…), đặt `categorySource = rule`.

### Chiều: Auth, ví, giao dịch

- [x] `POST /auth/demo`: **mỗi phiên sao chép** dữ liệu mẫu ra một user mới (`isDemo = true`), để nhiều giám khảo thử cùng lúc không đè nhau. Trả `accessToken` và `user`.
- [x] `POST /auth/login`, `GET /me` (kèm `hasPasskey`, `hasPin`).
- [x] JWT guard dùng chung.
- [x] `GET /wallet`.
- [x] `GET /transactions?month=&category=`, `PATCH /transactions/:id/category` (ghi `CategoryOverride` để lần sau tự áp dụng).
- [ ] **Deploy lần đầu lên VPS** (docker compose + Caddy), kiểm `https://api.<domain>/docs`.

**Xong ngày 1:** client đăng nhập dùng thử, xem số dư, lịch sử giao dịch, sửa nhóm chi tiêu.

---

## Ngày 2 – Chấm rủi ro, chuyển tiền, két an toàn, Face ID (phần lõi)

### Sáng: module `risk` và `ai-client`

- [ ] `risk.service.ts`: tính 7 luật trong [server/README.md](../README.md#chấm-rủi-ro-module-risk), mỗi luật trả `RiskReason` có `evidence` cụ thể (ví dụ "500.000đ → 2.000.000đ → 8.000.000đ", "Lớn gấp 6 lần mức bạn thường chuyển cho người lạ").
- [ ] Thống kê thói quen: trung vị chuyển cho người lạ 90 ngày, giờ hay chuyển, người nhận quen.
- [ ] Mức: `low` < 40 ≤ `medium` < 70 ≤ `high`. `unlockAfterSeconds`: high = 5, còn lại = 0.
- [ ] Viết unit test cho 3 kịch bản lừa và 2 giao dịch bình thường (chuyển cho mẹ, trả Shopee). Kịch bản lừa phải ra `high`, giao dịch bình thường phải ra `low`.
- [ ] `ai-client.service.ts`: axios gửi header `X-Internal-Key`, timeout 4 giây. Lỗi hoặc quá hạn thì ghép **lời giải thích soạn sẵn theo mã luật**, đặt `aiUsed: false`.
- [ ] Cache kết quả AI theo hash của payload cho các kịch bản demo.

### Sáng: chuyển tiền (F5, F6)

- [ ] `POST /transfers/check`: chấm luật → gọi `/v1/explain-risk` (AI) → lưu `TransferCheck` (hết hạn sau 10 phút) → trả `RiskResult` kèm `checkId`.
- [ ] `POST /transfers`:
  - `send`: trừ `balance`, tạo `Transaction` + `Transfer`. Nếu `level = high`, tạo `Notification` `transfer_followup` với `sendAt` = 15–30 phút sau (demo cho phép đặt 1 phút qua biến môi trường `FOLLOWUP_DELAY_SECONDS`).
  - `vault`: kiểm `webauthnToken` → chuyển tiền từ `balance` sang `vaultBalance`, tạo `VaultItem`.
  - `cancel`: đánh dấu `TransferCheck` đã dùng, lưu lại để chỉnh luật.
- [ ] Lỗi cần trả: `CHECK_EXPIRED`, `CHECK_ALREADY_USED`, `INSUFFICIENT_BALANCE`, `WEBAUTHN_REQUIRED`.

### Chiều: Face ID / PIN và két an toàn (F10)

- [ ] `webauthn` module với `@simplewebauthn/server`: register options/verify, authenticate options/verify. Thành công thì cấp `ActionToken` hiệu lực 2 phút, chỉ dùng một lần, gắn với `purpose`.
- [ ] `POST /auth/pin/set { pin }` và `POST /auth/pin/verify { pin, purpose }` cho máy không có sinh trắc học (cũng cấp `webauthnToken`).
- [ ] `GET /vault`, `POST /vault/deposit`, `POST /vault/:id/release`:
  - `target: wallet`: lúc nào cũng được.
  - `target: recipient`: chỉ khi đã qua `holdUntil`, chưa qua thì trả `VAULT_LOCKED` (HTTP 423).
- [ ] Deploy. Thử Face ID trên điện thoại thật qua HTTPS (WebAuthn **chỉ chạy trên HTTPS** hoặc `localhost`).

**Xong ngày 2:** chạy trọn luồng B và luồng D.

---

## Ngày 3 – Thông báo, kiểm nhanh, trợ lý, báo cáo, hoàn thiện demo

### Sáng: thông báo và tác vụ nền

- [ ] `GET /notifications`, `POST /notifications/:id/read`. Chỉ trả thông báo có `sendAt <= now`.
- [ ] Cron (`@nestjs/schedule`) mỗi phút:
  - Đẩy thông báo đến hạn qua Web Push (nếu có `PushSubscription`).
  - **Kiểm lại két:** với mỗi `VaultItem` đang `holding`, đếm báo cáo mới của người nhận. Có báo cáo mới thì cập nhật `latestAlert` và tạo thông báo `vault_alert`.
  - Két đến `holdUntil` thì tạo thông báo `vault_ready`.
- [ ] `POST /push/subscribe` (nên có, làm sau cùng nếu còn giờ).

### Sáng: kiểm nhanh (F7)

- [ ] `POST /quick-check`: nhận `multipart` (`image`, kèm `ocrText` nếu client đã chạy Tesseract.js) hoặc JSON `{ url, text }`.
  - Luật: tên miền trong danh sách nhái, từ khoá "lợi nhuận x%/ngày", "nhiệm vụ", "hoa hồng", "cọc", số tài khoản đã bị báo cáo.
  - Gọi AI `/v1/extract` (ảnh base64 chỉ giữ trong bộ nhớ) rồi `/v1/explain-risk`.
  - Giới hạn ảnh 5 MB, chỉ nhận `image/png`, `image/jpeg`, `image/webp`.

### Chiều: trợ lý, tổng kết, báo cáo (F2, F4, F8)

- [ ] `GET /insights/monthly`: backend tự tính `totalOut`, `totalIn`, `byCategory`, `changeVsLastMonth`, rồi gọi `/v1/summarize-month` để AI viết `summary`. Cache theo `userId + month`. AI lỗi thì dùng câu mẫu ghép từ số liệu.
- [ ] `POST /assistant/chat`: chuẩn bị `context` (số dư, két, thống kê tháng này và tháng trước, ngân sách, 20 giao dịch gần nhất), gọi `/v1/chat`. Câu dự phòng cho 5 loại câu hỏi mẫu: còn tiêu được bao nhiêu, chi nhiều nhất vào đâu, so tháng trước, gói định kỳ, mua món X có lỡ ngân sách không.
- [ ] `POST /reports`, `GET /help/scam-guide?type=` (nội dung soạn sẵn trong file JSON, kèm nguồn).
- [ ] Gắn số báo cáo vào luật `REPORTED_RECIPIENT`, evidence dạng "Đã có N người báo cáo tài khoản này".

### Cuối ngày: kiểm thử và chốt

- [ ] File e2e (`supertest`) chạy 4 luồng A–D bằng tài khoản dùng thử.
- [ ] Rà Swagger khớp với `docs/API.md`, có sai lệch thì sửa `docs/API.md` và báo client.
- [ ] Deploy bản cuối, chạy lại seed trên VPS, kiểm khi tắt AI service mọi endpoint vẫn trả về `aiUsed: false`.

**Xong ngày 3:** đủ mọi endpoint, demo chạy được cả khi AI hỏng.

---

## Client dùng được từ khi nào

| Cuối ngày | Endpoint sẵn sàng trên VPS                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 1           | `/auth/demo`, `/auth/login`, `/me`, `/wallet`, `/transactions`, `PATCH /transactions/:id/category`                              |
| 2           | `/transfers/check`, `/transfers`, `/webauthn/*`, `/auth/pin/*`, `/vault/*`                                                        |
| 3           | `/notifications/*`, `/push/subscribe`, `/quick-check`, `/insights/monthly`, `/assistant/chat`, `/reports`, `/help/scam-guide` |

## Ngoài phạm vi 3 ngày

- F3 ngân sách theo nhóm và mục tiêu tiết kiệm: hiện chỉ có một `monthlyBudget` để phục vụ luật `OVER_BUDGET` và câu hỏi trợ lý.
- Kiểm tuổi tên miền thật (WHOIS): dùng danh sách tên miền nhái soạn sẵn thay thế.
- Đọc file sao kê PDF/Excel.
