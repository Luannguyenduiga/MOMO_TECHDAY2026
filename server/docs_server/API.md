# Đặc tả API – Khoan Đã

Tài liệu thống nhất giữa **Frontend (Next.js)**, **Backend (NestJS)** và **AI service (FastAPI)**.
Đổi API nào thì sửa file này trước, báo cả nhóm rồi mới sửa code.

```
Frontend ──HTTPS──► Backend NestJS (api.<domain>)  ──mạng nội bộ Docker──►  AI service FastAPI
                       │                                                     (không mở ra internet)
                       └── PostgreSQL
```

- **FE chỉ gọi Backend NestJS.** FE không bao giờ gọi thẳng AI service.
- Backend NestJS tự tính **điểm rủi ro bằng luật cố định** và thống kê thói quen, rồi mới gọi AI để **giải thích** và **tìm thủ đoạn giống nhất**. AI lỗi hoặc chậm quá 4 giây thì dùng lời giải thích soạn sẵn, trả `aiUsed: false`.
- Mọi con số tài chính do Backend tính. AI chỉ diễn giải.

---

## Quy ước chung

| Mục         | Quy ước                                                                                |
| ------------ | ---------------------------------------------------------------------------------------- |
| Base URL     | `https://api.<domain>/api` (local: `http://localhost:3001/api`)                      |
| Xác thực   | Header `Authorization: Bearer <accessToken>`                                           |
| Tiền        | Số nguyên, đơn vị **đồng** (VND). Ví dụ `8000000`                       |
| Thời gian   | ISO 8601, ví dụ `2026-11-20T10:30:00+07:00`                                          |
| Lỗi         | `{ "error": { "code": "VAULT_LOCKED", "message": "..." } }` kèm HTTP status phù hợp |
| Mức rủi ro | `"low"` · `"medium"` · `"high"`                                                  |

### Mã lỗi

| HTTP | `code`                                      |
| ---- | --------------------------------------------- |
| 400  | `VALIDATION_ERROR`                          |
| 401  | `UNAUTHORIZED`                              |
| 402  | `INSUFFICIENT_BALANCE`                      |
| 403  | `WEBAUTHN_REQUIRED` · `WEBAUTHN_INVALID` |
| 404  | `NOT_FOUND`                                 |
| 409  | `CHECK_ALREADY_USED`                        |
| 410  | `CHECK_EXPIRED`                             |
| 413  | `IMAGE_TOO_LARGE`                           |
| 423  | `VAULT_LOCKED`                              |

### Kiểu dữ liệu dùng chung

```ts
type RiskLevel = "low" | "medium" | "high";

type RiskReason = {
  code: string;          // ví dụ "NEW_RECIPIENT", "AMOUNT_UNUSUAL", "ESCALATING_TRANSFERS"
  message: string;       // câu ngắn hiển thị cho người dùng
  evidence?: string;     // bằng chứng cụ thể, ví dụ "Lớn gấp 6 lần mức bạn thường chuyển"
};

type ScamMatch = {
  id: string;
  title: string;         // ví dụ "Lừa làm nhiệm vụ nhận hoa hồng"
  source: string;        // ví dụ "Bộ Công an"
  url?: string;
};

type RiskResult = {
  riskScore: number;     // 0–100
  level: RiskLevel;
  reasons: RiskReason[];
  explanation: string;   // 1–3 câu dễ hiểu
  scamMatch?: ScamMatch;
  unlockAfterSeconds: number; // số giây trước khi hiện nút "Vẫn chuyển" (0 nếu rủi ro thấp)
  aiUsed: boolean;       // false nếu đang dùng lời giải thích dự phòng
};
```

---

## 1. Xác thực

| Method | Endpoint        | Mô tả                                                            |
| ------ | --------------- | ------------------------------------------------------------------ |
| POST   | `/auth/demo`  | Tạo phiên dùng thử với tài khoản mẫu (3 tháng giao dịch) |
| POST   | `/auth/login` | Đăng nhập `{ email, password }`                               |
| GET    | `/me`         | Thông tin người dùng hiện tại                                |

Phản hồi `/auth/demo` và `/auth/login`:

```json
{ "accessToken": "eyJ...", "user": { "id": "u_1", "name": "Minh", "hasPasskey": false } }
```

## 2. Ví và giao dịch

| Method | Endpoint                                          | Mô tả                                             |
| ------ | ------------------------------------------------- | --------------------------------------------------- |
| GET    | `/wallet`                                       | `{ balance, vaultBalance }`                       |
| GET    | `/transactions?month=2026-11&category=shopping` | Danh sách giao dịch                               |
| PATCH  | `/transactions/:id/category`                    | Người dùng sửa nhóm chi tiêu `{ category }` |

Giao dịch:

```json
{
  "id": "tx_1",
  "type": "out",
  "amount": 250000,
  "counterparty": { "name": "NGUYEN VAN A", "account": "0123456789", "bank": "VCB" },
  "note": "tien hang",
  "category": "shopping",
  "createdAt": "2026-11-18T20:15:00+07:00"
}
```

Nhóm chi tiêu (`category`): `food` · `shopping` · `bills` · `transport` · `family` · `entertainment` · `health` · `transfer` · `other`

## 3. Chuyển tiền (F5, F6)

### 3.1. Kiểm trước khi chuyển

`POST /transfers/check`

```json
{
  "recipient": { "account": "0987654321", "bank": "MB", "name": "TRAN THI B" },
  "amount": 8000000,
  "note": "nap nhiem vu",
  "sourceUrl": "https://shop-la.example"
}
```

Phản hồi: `RiskResult` kèm `checkId` (hiệu lực 10 phút).

```json
{
  "checkId": "chk_1",
  "riskScore": 86,
  "level": "high",
  "reasons": [
    { "code": "ESCALATING_TRANSFERS", "message": "Lần thứ 3 trong ngày, mỗi lần nhiều hơn", "evidence": "500.000đ → 2.000.000đ → 8.000.000đ" },
    { "code": "AMOUNT_UNUSUAL", "message": "Lớn gấp 6 lần mức bạn thường chuyển cho người lạ" }
  ],
  "explanation": "Bạn chưa từng chuyển quá 1,5 triệu cho người lạ. Đây là kiểu lừa làm nhiệm vụ nhận hoa hồng.",
  "scamMatch": { "id": "scam_task", "title": "Lừa làm nhiệm vụ nhận hoa hồng", "source": "Bộ Công an" },
  "unlockAfterSeconds": 5,
  "aiUsed": true
}
```

### 3.2. Thực hiện lựa chọn

`POST /transfers`

```json
{ "checkId": "chk_1", "action": "send" }
{ "checkId": "chk_1", "action": "vault", "holdHours": 24, "webauthnToken": "wa_..." }
{ "checkId": "chk_1", "action": "cancel" }
```

| `action` | Kết quả                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------- |
| `send`   | Chuyển ngay. Nếu `level = "high"`, Backend hẹn thông báo nhắc lại sau 15–30 phút |
| `vault`  | Tiền vào két, bắt buộc có `webauthnToken` (Face ID) và `holdHours`               |
| `cancel` | Huỷ, ghi nhận để cải thiện luật                                                      |

Phản hồi: `{ "status": "sent" | "vaulted" | "cancelled", "transferId"?: "...", "vaultItemId"?: "..." }`

## 4. Két an toàn (F10)

| Method | Endpoint               | Mô tả                                                             |
| ------ | ---------------------- | ------------------------------------------------------------------- |
| GET    | `/vault`             | Danh sách khoản trong két                                        |
| POST   | `/vault/deposit`     | Tự gửi tiết kiệm `{ amount, holdHours, webauthnToken }`       |
| POST   | `/vault/:id/release` | Lấy tiền ra `{ target: "recipient" \| "wallet", webauthnToken }` |

Khoản trong két:

```json
{
  "id": "v_1",
  "amount": 8000000,
  "origin": "transfer",
  "recipient": { "account": "0987654321", "bank": "MB", "name": "TRAN THI B" },
  "holdUntil": "2026-11-21T10:30:00+07:00",
  "status": "holding",
  "latestAlert": "Tài khoản người nhận vừa bị 2 người báo cáo"
}
```

Quy tắc:

- `target: "wallet"`: làm được **bất cứ lúc nào**.
- `target: "recipient"`: chỉ khi đã qua `holdUntil`, nếu chưa thì trả lỗi `VAULT_LOCKED`.
- Cả hai đều bắt buộc `webauthnToken`.

## 5. Face ID – WebAuthn

| Method | Endpoint                           | Mô tả                                                                                   |
| ------ | ---------------------------------- | ----------------------------------------------------------------------------------------- |
| POST   | `/webauthn/register/options`     | Lấy options để đăng ký passkey                                                      |
| POST   | `/webauthn/register/verify`      | Gửi kết quả đăng ký từ trình duyệt                                               |
| POST   | `/webauthn/authenticate/options` | Lấy options để xác thực, body `{ purpose: "vault_deposit" \| "vault_release" }`     |
| POST   | `/webauthn/authenticate/verify`  | Gửi kết quả xác thực, trả `{ webauthnToken }` hiệu lực 2 phút, dùng một lần |

FE dùng `@simplewebauthn/browser`, BE dùng `@simplewebauthn/server`.
Máy không có sinh trắc học: đặt PIN bằng `POST /auth/pin/set { pin }`, rồi dùng `POST /auth/pin/verify { pin, purpose }`, cũng trả `webauthnToken`.

## 6. Kiểm nhanh (F7)

`POST /quick-check` – `multipart/form-data` với `image` (≤ 5 MB) và `ocrText` không bắt buộc (chữ FE đã đọc bằng Tesseract.js), **hoặc** JSON `{ "url": "...", "text": "..." }`

Phản hồi: `RiskResult` kèm phần AI đọc được:

```json
{
  "extracted": { "kind": "invitation", "merchantName": "...", "amount": 500000, "recipient": null, "claims": ["Lợi nhuận 30%/ngày"] },
  "riskScore": 92, "level": "high", "reasons": [], "explanation": "...", "scamMatch": {}, "unlockAfterSeconds": 0, "aiUsed": true
}
```

## 7. Trợ lý và tổng kết (F2, F4)

| Method | Endpoint                            | Mô tả                                                                                              |
| ------ | ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| GET    | `/insights/monthly?month=2026-11` | `{ summary, stats: { totalOut, totalIn, byCategory: [{ category, amount }], changeVsLastMonth } }` |
| POST   | `/assistant/chat`                 | `{ message, history?: [{ role, content }] }` trả `{ reply }`                                    |

## 8. Thông báo

| Method | Endpoint                    | Mô tả                                        |
| ------ | --------------------------- | ---------------------------------------------- |
| GET    | `/notifications`          | Thông báo trong website (luôn hoạt động) |
| POST   | `/notifications/:id/read` | Đánh dấu đã đọc                         |
| POST   | `/push/subscribe`         | Đăng ký Web Push (nên có)                 |

Thông báo:

```json
{ "id": "n_1", "type": "transfer_followup", "title": "Bạn vừa chuyển 8 triệu cho tài khoản lạ", "body": "Nếu thấy không ổn, bấm vào đây.", "action": { "kind": "open_scam_help", "transferId": "tr_1" }, "createdAt": "...", "read": false }
```

## 9. Báo cáo và hỗ trợ khi bị lừa (F8)

| Method | Endpoint                       | Mô tả                                            |
| ------ | ------------------------------ | -------------------------------------------------- |
| POST   | `/reports`                   | `{ transferId?, recipientAccount, description }` |
| GET    | `/help/scam-guide?type=task` | Các bước xử lý theo loại lừa                |

---

# API nội bộ: Backend NestJS ↔ AI service

- Base URL: `http://ai-service:8000` (trong Docker), local `http://localhost:8000`
- Header bắt buộc: `X-Internal-Key: <AI_INTERNAL_KEY>`
- Backend đặt **timeout 4 giây** cho mỗi lời gọi; quá hạn thì dùng dự phòng.

| Method | Endpoint                | Gửi lên                                                                                      | Trả về                                        |
| ------ | ----------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| GET    | `/health`             |                                                                                                | `{ status: "ok" }`                            |
| POST   | `/v1/extract`         | `{ kind: "transaction_history" \| "invitation" \| "payment_page", imageBase64?, url?, text? }` | Dữ liệu có cấu trúc theo `kind`          |
| POST   | `/v1/explain-risk`    | `{ riskScore, level, reasons, transfer: { amount, recipient, note, sourceUrl } }`            | `{ explanation, scamMatch? }`                 |
| POST   | `/v1/rag/search`      | `{ query, topK }`                                                                            | `{ matches: [ScamMatch & { score }] }`        |
| POST   | `/v1/classify`        | `{ transactions: [{ id, counterparty, note, amount }] }`                                     | `{ results: [{ id, category, confidence }] }` |
| POST   | `/v1/summarize-month` | `{ stats }` (số liệu Backend đã tính)                                                   | `{ summary }`                                 |
| POST   | `/v1/chat`            | `{ message, history, context }`                                                              | `{ reply }`                                   |

`context` của `/v1/chat` do Backend chuẩn bị sẵn: số dư, số dư két, thống kê tháng này và tháng trước, ngân sách, 20 giao dịch gần nhất. AI **chỉ được trả lời dựa trên `context`**, không tự tạo con số.
