# Frontend – Khoan Đã (Next.js PWA)

Website dạng PWA: ví giả lập, chuyển tiền có kiểm rủi ro, két an toàn có Face ID, kiểm nhanh lời mời, trợ lý tài chính.

> Tài liệu này tóm tắt các endpoint để client làm. **Nguồn chuẩn là [../docs/API.md](../docs/API.md).** Hai chỗ khác nhau thì theo `docs/API.md` và báo backend.
> Swagger (xem và gọi thử trực tiếp): `https://api.<domain>/docs` · local `http://localhost:3001/docs`

## Kết nối

| Mục | Giá trị |
|---|---|
| Base URL | `NEXT_PUBLIC_API_URL` = `https://api.<domain>/api` (local `http://localhost:3001/api`) |
| Xác thực | Header `Authorization: Bearer <accessToken>` cho mọi endpoint, trừ `/auth/demo` và `/auth/login` |
| Tiền | Số nguyên, đơn vị đồng. Client tự định dạng `8.000.000đ` |
| Thời gian | ISO 8601 có múi giờ `+07:00` |
| Lỗi | `{ "error": { "code": "...", "message": "..." } }`. Hiển thị `message` cho người dùng, rẽ nhánh theo `code` |

**Client chỉ gọi backend NestJS**, không bao giờ gọi thẳng AI service.

### Lịch backend có endpoint (theo [kế hoạch server](../server/docs_server/KE_HOACH_SERVER_3_NGAY.md))

| Cuối ngày | Có sẵn | Client làm trước bằng dữ liệu giả |
|---|---|---|
| 1 | Auth, ví, giao dịch | — |
| 2 | Chuyển tiền, két, Face ID / PIN | Màn cảnh báo rủi ro, két |
| 3 | Thông báo, kiểm nhanh, tổng kết, trợ lý, báo cáo | Màn trợ lý, kiểm nhanh |

Endpoint nào chưa có thì dùng dữ liệu giả theo đúng ví dụ JSON bên dưới (gợi ý: MSW hoặc file `mocks/*.json`), đổi sang API thật chỉ cần sửa một chỗ.

---

## Kiểu dữ liệu dùng chung (TypeScript)

```ts
type RiskLevel = "low" | "medium" | "high";
type Category = "food" | "shopping" | "bills" | "transport" | "family"
              | "entertainment" | "health" | "transfer" | "other";

type Party = { name: string; account: string; bank: string };

type RiskReason = { code: string; message: string; evidence?: string };
type ScamMatch  = { id: string; title: string; source: string; url?: string };

type RiskResult = {
  riskScore: number;           // 0–100
  level: RiskLevel;
  reasons: RiskReason[];
  explanation: string;         // 1–3 câu
  scamMatch?: ScamMatch;
  unlockAfterSeconds: number;  // số giây trước khi hiện nút "Vẫn chuyển"
  aiUsed: boolean;             // false = lời giải thích dự phòng (vẫn hiển thị bình thường)
};

type Transaction = {
  id: string; type: "in" | "out"; amount: number;
  counterparty: Party; note: string; category: Category; createdAt: string;
};

type VaultItem = {
  id: string; amount: number; origin: "transfer" | "deposit";
  recipient?: Party; holdUntil: string;
  status: "holding" | "released_wallet" | "released_recipient";
  latestAlert?: string;
};

type Notification = {
  id: string; type: "transfer_followup" | "vault_alert" | "vault_ready" | "insight";
  title: string; body: string;
  action?: { kind: "open_scam_help" | "open_vault" | "open_insights"; transferId?: string; vaultItemId?: string };
  createdAt: string; read: boolean;
};
```

---

## Danh sách endpoint

### 1. Xác thực

| Method | Endpoint | Body | Trả về |
|---|---|---|---|
| POST | `/auth/demo` | — | `{ accessToken, user }` |
| POST | `/auth/login` | `{ email, password }` | `{ accessToken, user }` |
| GET | `/me` | — | `{ id, name, email, hasPasskey, hasPin }` |
| POST | `/auth/pin/set` | `{ pin }` (6 số) | `{ ok: true }` |
| POST | `/auth/pin/verify` | `{ pin, purpose }` | `{ webauthnToken }` |

- Nút **"Dùng thử"** gọi `/auth/demo`. Mỗi lần gọi là một tài khoản mẫu riêng, có sẵn 3 tháng giao dịch và kịch bản lừa.
- Lưu `accessToken` trong bộ nhớ hoặc `localStorage`. Gặp HTTP 401 thì quay về màn đăng nhập.

### 2. Ví và giao dịch

| Method | Endpoint | Body / Query | Trả về |
|---|---|---|---|
| GET | `/wallet` | — | `{ balance, vaultBalance }` |
| GET | `/transactions` | `?month=2026-11&category=shopping` (cả hai không bắt buộc) | `Transaction[]` |
| PATCH | `/transactions/:id/category` | `{ category }` | `Transaction` |

Người dùng sửa nhóm thì backend ghi nhớ, lần sau giao dịch với cùng người nhận sẽ tự vào nhóm đó.

### 3. Chuyển tiền: luồng quan trọng nhất (F5, F6)

**Bước 1:** `POST /transfers/check`
```json
{
  "recipient": { "account": "0987654321", "bank": "MB", "name": "TRAN THI B" },
  "amount": 8000000,
  "note": "nap nhiem vu",
  "sourceUrl": "https://shop-la.example"
}
```
- `sourceUrl` không bắt buộc, chỉ gửi khi người dùng đến từ link thanh toán.
- **Quét QR:** client tự đọc mã VietQR (ví dụ thư viện `html5-qrcode`), tách ra `account`, `bank`, `amount`, `note` rồi gọi endpoint này như chuyển khoản thường.

Trả về `RiskResult & { checkId }`. `checkId` hết hạn sau 10 phút.

**Bước 2:** hiển thị theo `level`

| `level` | Giao diện |
|---|---|
| `low` | Một dòng nhắc nhẹ (nếu `reasons` không rỗng), nút **Chuyển** như bình thường |
| `medium` | Thẻ cảnh báo: `explanation` và danh sách `reasons` (`message` + `evidence`). Nút **Huỷ** / **Vẫn chuyển** |
| `high` | **Toàn màn hình:** `explanation`, `reasons`, `scamMatch` (tiêu đề + nguồn + link), 1–2 câu hỏi nhanh ("Có ai yêu cầu bạn chuyển gấp hoặc giữ bí mật không?"). Ba nút: **Huỷ** · **Gửi nhờ vào két** · **Vẫn chuyển**. Nút "Vẫn chuyển" **chỉ hiện sau `unlockAfterSeconds` giây** (hiện đồng hồ đếm ngược) |

**Bước 3:** `POST /transfers`
```json
{ "checkId": "chk_1", "action": "send" }
{ "checkId": "chk_1", "action": "vault", "holdHours": 24, "webauthnToken": "wa_..." }
{ "checkId": "chk_1", "action": "cancel" }
```
Trả về `{ status: "sent" | "vaulted" | "cancelled", transferId?, vaultItemId? }`.

- `vault`: phải quét Face ID trước (mục 5, `purpose: "vault_deposit"`) để lấy `webauthnToken`. Lựa chọn thời gian chờ: 1 giờ · 24 giờ · tự đặt.
- `send` khi `level = high`: backend tự tạo thông báo nhắc lại sau 15–30 phút. Client không cần làm gì thêm.

### 4. Két an toàn (F10)

| Method | Endpoint | Body | Trả về |
|---|---|---|---|
| GET | `/vault` | — | `VaultItem[]` |
| POST | `/vault/deposit` | `{ amount, holdHours, webauthnToken }` | `VaultItem` |
| POST | `/vault/:id/release` | `{ target: "wallet" \| "recipient", webauthnToken }` | `VaultItem` |

- Nút **"Trả về ví"**: lúc nào cũng bấm được.
- Nút **"Chuyển cho người nhận"**: chỉ bật khi đã qua `holdUntil`. Trước đó thì hiện đồng hồ đếm ngược. Nếu backend vẫn trả lỗi `VAULT_LOCKED` thì hiện `message`.
- Có `latestAlert` thì hiện nổi bật trên thẻ khoản tiền (ví dụ "Tài khoản người nhận vừa bị 2 người báo cáo").
- `webauthnToken` lấy với `purpose: "vault_release"`.

### 5. Face ID / vân tay (WebAuthn)

Dùng `@simplewebauthn/browser`. **Chỉ chạy trên HTTPS hoặc `localhost`.**

| Method | Endpoint | Body | Trả về |
|---|---|---|---|
| POST | `/webauthn/register/options` | — | options cho `startRegistration` |
| POST | `/webauthn/register/verify` | kết quả `startRegistration` | `{ verified: true }` |
| POST | `/webauthn/authenticate/options` | `{ purpose: "vault_deposit" \| "vault_release" }` | options cho `startAuthentication` |
| POST | `/webauthn/authenticate/verify` | kết quả `startAuthentication` | `{ webauthnToken }` (2 phút, dùng 1 lần) |

```ts
import { startRegistration, startAuthentication } from "@simplewebauthn/browser";

// Đăng ký (một lần, khi /me trả hasPasskey = false)
const regOpts = await api.post("/webauthn/register/options");
await api.post("/webauthn/register/verify", await startRegistration({ optionsJSON: regOpts }));

// Mỗi lần gửi vào hoặc lấy ra khỏi két
const authOpts = await api.post("/webauthn/authenticate/options", { purpose: "vault_release" });
const { webauthnToken } = await api.post("/webauthn/authenticate/verify",
  await startAuthentication({ optionsJSON: authOpts }));
```

Máy không có sinh trắc học, hoặc người dùng bấm "Dùng mã PIN": gọi `/auth/pin/verify { pin, purpose }`, cũng nhận về `webauthnToken`.

### 6. Kiểm nhanh (F7)

`POST /quick-check`, có 2 cách gửi:
- `multipart/form-data`: `image` (png/jpeg/webp, ≤ 5 MB), thêm `ocrText` nếu đã chạy OCR.
- JSON: `{ "url": "...", "text": "..." }` khi người dùng dán link hoặc dán đoạn chữ.

**OCR chạy ở client:** dùng `tesseract.js` với ngôn ngữ `vie` để đọc chữ trong ảnh, rồi gửi kèm `ocrText` cùng ảnh. Backend gửi chữ cho AI, chỉ khi cần mới gọi mô hình đọc ảnh, nên nhanh và rẻ hơn.

Trả về:
```json
{
  "extracted": { "kind": "invitation", "merchantName": "...", "amount": 500000, "recipient": null, "claims": ["Lợi nhuận 30%/ngày"] },
  "riskScore": 92, "level": "high", "reasons": [], "explanation": "...",
  "scamMatch": { "id": "scam_invest", "title": "...", "source": "Bộ Công an" },
  "unlockAfterSeconds": 0, "aiUsed": true
}
```
Hiển thị: đây là gì (`extracted`), có đáng tin không (`level`, `explanation`), giống chiêu lừa nào (`scamMatch` kèm nguồn), nên làm gì tiếp.

### 7. Tổng kết và trợ lý (F2, F4)

| Method | Endpoint | Body / Query | Trả về |
|---|---|---|---|
| GET | `/insights/monthly` | `?month=2026-11` | `{ summary, stats: { totalOut, totalIn, byCategory: [{ category, amount }], changeVsLastMonth } }` |
| POST | `/assistant/chat` | `{ message, history?: [{ role: "user" \| "assistant", content }] }` | `{ reply }` |

- `stats` dùng để vẽ biểu đồ, `summary` là đoạn văn hiển thị phía trên biểu đồ.
- Gợi ý sẵn các câu hỏi dạng chip: "Tháng này mình còn tiêu được bao nhiêu?", "Mình chi nhiều nhất vào đâu?", "So với tháng trước thế nào?", "Mình đang có gói đăng ký nào?", "Mua món 3 triệu có lỡ ngân sách không?".
- Client tự giữ `history` (tối đa 6 lượt gần nhất).

### 8. Thông báo

| Method | Endpoint | Body | Trả về |
|---|---|---|---|
| GET | `/notifications` | — | `Notification[]` (mới nhất trước) |
| POST | `/notifications/:id/read` | — | `{ ok: true }` |
| POST | `/push/subscribe` | `PushSubscription` của trình duyệt (`subscription.toJSON()`) | `{ ok: true }` |

- Gọi `/notifications` lại mỗi 30 giây khi tab đang mở (polling), hiện chấm đỏ nếu có thông báo chưa đọc.
- Web Push: lấy `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, đăng ký trong service worker của PWA rồi gửi lên `/push/subscribe`.
- Bấm thông báo thì điều hướng theo `action.kind`:
  - `open_scam_help` → trang "Tôi nghĩ mình bị lừa"
  - `open_vault` → két
  - `open_insights` → tổng kết

### 9. Báo cáo và hỗ trợ khi bị lừa (F8)

| Method | Endpoint | Body / Query | Trả về |
|---|---|---|---|
| POST | `/reports` | `{ transferId?, recipientAccount, description }` | `{ id }` |
| GET | `/help/scam-guide` | `?type=task` (`task` · `invest` · `fake_shop` · `loan_app` · `recovery`) | `{ type, title, steps: [{ title, detail }], contacts: [{ name, phone?, url? }], source }` |

Nút **"Tôi nghĩ mình bị lừa"** luôn có ở trang chủ và trong thông báo nhắc lại. Giọng văn hướng dẫn từng bước, không trách móc.

---

## Mã lỗi cần xử lý

| HTTP | `code` | Client làm gì |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Hiện lỗi dưới ô nhập |
| 401 | `UNAUTHORIZED` | Về màn đăng nhập |
| 402 | `INSUFFICIENT_BALANCE` | "Số dư không đủ" |
| 403 | `WEBAUTHN_REQUIRED` / `WEBAUTHN_INVALID` | Mở lại bước quét Face ID hoặc nhập PIN |
| 404 | `NOT_FOUND` | Thông báo không tìm thấy |
| 410 | `CHECK_EXPIRED` | Gọi lại `/transfers/check` |
| 409 | `CHECK_ALREADY_USED` | Quay về màn chuyển tiền |
| 423 | `VAULT_LOCKED` | Hiện thời gian còn lại đến `holdUntil` |
| 413 | `IMAGE_TOO_LARGE` | "Ảnh tối đa 5 MB" |

## Kịch bản demo (tài khoản dùng thử)

| Kịch bản | Thao tác | Kết quả mong đợi |
|---|---|---|
| Làm nhiệm vụ | Chuyển 8.000.000đ cho `0987654321 / MB / TRAN THI B`, nội dung "nap nhiem vu" | `high`, có lý do `ESCALATING_TRANSFERS` (500k → 2tr → 8tr) |
| Bình thường | Chuyển 2.000.000đ cho mẹ (người nhận quen trong lịch sử) | `low` |
| Két an toàn | Ở kịch bản 1, chọn "Gửi nhờ vào két" 1 giờ | Tiền vào két, trả về ví được ngay |
| Kiểm nhanh | Tải ảnh lời mời "lợi nhuận 30%/ngày" | `high`, `scamMatch` đầu tư lợi nhuận cao |

## Chạy ở máy cá nhân

```bash
cd client
pnpm install
# .env.local
# NEXT_PUBLIC_API_URL=http://localhost:3001/api
# NEXT_PUBLIC_VAPID_PUBLIC_KEY=
pnpm run dev   # http://localhost:3000
```

Thư viện gợi ý: `@simplewebauthn/browser` · `tesseract.js` · `html5-qrcode` · `next-pwa` (hoặc `@serwist/next`).
